#!/usr/bin/env bash
# Makes a user of its own for the factory's agents on a Linux server with systemd and nftables. Read it, then run it once:
#
#   sudo scripts/make-user.sh "<Pi's public SSH key>" [name, else factory]
#
# The user has a home nobody else sees and no password, may not become root, takes at most half of the memory, and reaches
# the internet and its own test servers but no other service of this server and nothing in the private network. Pi reaches
# it over SSH with that key: add this server to Pi as an SSH host with this user, sign in to GitHub there (gh auth login),
# and choose that machine in the factory's settings. Running it again changes nothing that is right already.
set -euo pipefail

die() { echo "make-user.sh: $1" >&2; exit 1; }

key=${1:-}
name=${2:-factory}
[ "$(id -u)" = 0 ] || die "run it with sudo, after you have read it"
[[ $key =~ ^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp[0-9]+|sk-[a-z0-9@.-]+)\ [A-Za-z0-9+/=]+(\ [^$'\n']*)?$ ]] ||
	die "the first argument is Pi's public SSH key, one line that begins with ssh-ed25519 or the like"
[[ $name =~ ^[a-z][a-z0-9-]{0,30}$ ]] || die "a user's name has small letters, digits and dashes"
for program in useradd usermod runuser nft systemctl; do command -v "$program" > /dev/null || die "$program is missing"; done

if id "$name" > /dev/null 2>&1; then
	[ "$(id -u "$name")" -ge 1000 ] || die "$name is a user of the system"
	[ "$(id -nG "$name")" = "$(id -gn "$name")" ] || die "$name is in other groups ($(id -nG "$name")): take it out of them first"
else
	useradd --create-home --user-group --shell /bin/bash --comment "Pi Roam factory agents" "$name"
fi
number=$(id -u "$name")
home=$(getent passwd "$name" | cut -d: -f6)
chmod 700 "$home"
# As the user itself: all in its home is its own to change, so a link there must lead nowhere it couldn't go by itself.
# shellcheck disable=SC2016 # that shell reads the names, not this one
runuser -u "$name" -- env HOME="$home" sh -c '
	set -eu
	umask 077
	mkdir -p "$HOME/.ssh"
	chmod 700 "$HOME/.ssh"
	touch "$HOME/.ssh/authorized_keys"
	chmod 600 "$HOME/.ssh/authorized_keys"
	grep -qxF "$1" "$HOME/.ssh/authorized_keys" || echo "$1" >> "$HOME/.ssh/authorized_keys"
' sh "$key"

# The firewall knows the user by its number. A program that takes one of the further numbers useradd hands out would pass.
for list in uid gid; do
	{ grep -E "^($name|$number):" "/etc/sub$list" 2> /dev/null || true; } | while IFS=: read -r _ first count; do
		usermod "--del-sub${list}s" "$first-$((first + count - 1))" "$name"
	done
	! grep -Eqs "^($name|$number):" "/etc/sub$list" || die "$name still has numbers in /etc/sub$list: take them out first"
done

# At most half of the memory, and the processor only while nothing else wants it.
names=$(awk '$1 == "nameserver" { sub(/%.*/, "", $2); print $2 }' /etc/resolv.conf | paste -sd ' ' -)
half=$(awk '/^MemTotal:/ { printf "%d", $2 / 2 }' /proc/meminfo)
slice=/etc/systemd/system/user-$number.slice.d
mkdir -p "$slice"
cat > "$slice/50-$name.conf" << EOF
[Slice]
CPUWeight=20
IOWeight=20
MemoryHigh=$((half * 2 / 3))K
MemoryMax=${half}K
TasksMax=3000
# The private network once more, whatever number a program there has; the name servers stay open.
IPAddressDeny=10.0.0.0/8 100.64.0.0/10 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 fc00::/7 fe80::/10
${names:+IPAddressAllow=$names}
EOF

# Its own servers live on ports 20000 to 60999. What others listen on there now stays closed to it, too.
others=$(awk -v me="$number" 'FNR > 1 && ($4 == "0A" || $4 == "07") && $8 != me { sub(/.*:/, "", $2); print "0x" $2 }' \
	/proc/net/tcp /proc/net/tcp6 /proc/net/udp /proc/net/udp6 2> /dev/null | xargs -r printf '%d\n' |
	awk '$1 + 0 >= 20000 && $1 + 0 <= 60999' | sort -un | paste -sd, - || true)
rules=/etc/$name-user.nft
{
	echo "# The user $name reaches the internet and its own test servers, nothing else of this server. By make-user.sh."
	echo "table inet ${name//-/_}_user"
	echo "delete table inet ${name//-/_}_user"
	echo "table inet ${name//-/_}_user {"
	echo "	chain out {"
	echo "		type filter hook output priority filter; policy accept;"
	echo "		meta skuid != $number return"
	for server in $names; do
		family=ip; [[ $server == *:* ]] && family=ip6
		echo "		$family daddr $server meta l4proto { tcp, udp } th dport 53 accept"
	done
	[ -z "$others" ] || echo "		fib daddr type local meta l4proto { tcp, udp } th dport { $others } counter reject"
	echo "		fib daddr type local meta l4proto { tcp, udp } th dport 20000-60999 accept"
	echo "		fib daddr type local counter reject"
	echo "		ip daddr { 10.0.0.0/8, 100.64.0.0/10, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16 } counter reject"
	echo "		ip6 daddr { fc00::/7, fe80::/10 } counter reject"
	echo "	}"
	echo "}"
} > "$rules"
nft --check --file "$rules" || die "the firewall's rules in $rules are refused; nothing of them is in force"

service=$name-user-firewall.service
cat > "/etc/systemd/system/$service" << EOF
[Unit]
Description=What the user $name may reach on this server
After=network-pre.target nftables.service
Before=ssh.service sshd.service
# That one throws away every rule when it starts or loads its file again; these come back after it.
PartOf=nftables.service
ReloadPropagatedFrom=nftables.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=$(command -v nft) -f $rules
ExecReload=$(command -v nft) -f $rules
ExecStop=$(command -v nft) delete table inet ${name//-/_}_user

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --quiet "$service"
systemctl restart "$service"

open=$(find /root /home -mindepth 0 -maxdepth 1 -type d -perm /o=rx ! -path /home ! -path "$home" 2> /dev/null || true)
cat << EOF
The user $name is ready: its home is $home, its number $number.

Next: add this server to Pi as an SSH host with the user $name, run "gh auth login" as $name, choose that machine in the
factory's settings, and press "Check the setup" there. The check tries what the agents must not be able to do.
${open:+
These folders are open to everybody on this server, so to the agents, too. Close them with chmod o-rx:
$open
}
To undo all of it, with everything in $home (what still runs as $name ends first):
  systemctl stop user-$number.slice
  userdel --remove $name
  systemctl disable --now $service
  rm /etc/systemd/system/$service $rules $slice/50-$name.conf
  rmdir $slice
  systemctl daemon-reload
EOF
