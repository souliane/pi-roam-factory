# shellcheck shell=bash
# How `update.sh` asks Pi, systemd and Pi's log, and stops and starts Pi. It reads and sets the variables of that script.
# shellcheck disable=SC2154,SC2034 # those variables are set there, and read there

find_tools() {
	roam_bin=$(command -v pi-roam || echo "$HOME/.local/bin/pi-roam")
	[ -x "$roam_bin" ] || die "pi-roam is not on the PATH. Run this as the user Pi runs as."
	# The installer's build has its own Node beside the command; else Pi runs on the one on the PATH.
	node=$(dirname "$(readlink -f "$roam_bin")")/../node/bin/node
	[ -x "$node" ] || node=$(command -v node) || die "Node is not on the PATH. Pi Roam needs it, and so does this."
	# A chat's shell need not know where the user's systemd answers.
	if [ -z "${XDG_RUNTIME_DIR:-}" ] && [ -d "/run/user/$(id -u)" ]; then
		XDG_RUNTIME_DIR=/run/user/$(id -u)
		export XDG_RUNTIME_DIR
	fi
}
roam() { "$roam_bin" "$@" ${PI_ROAM_DIR:+--dir "$PI_ROAM_DIR"}; }
reads() { "$node" --no-warnings "$here/read.ts" "$@"; }

answers() { [[ $(roam status 2> /dev/null) == "$1"* ]]; }
running() { answers running; }
stopped() { answers 'not running'; }
status_of() { roam status 2> /dev/null | awk -v name="$1" '$1 == name { $1 = ""; print substr($0, 2) }' || true; }

locate_pi() {
	local paths
	[ -z "${PI_ROAM_DIR:-}" ] || PI_ROAM_DIR=$(readlink -f "$PI_ROAM_DIR")
	paths=$(roam paths --json) || die "pi-roam could not say where Pi keeps its files."
	{ read -r data; read -r log; } < <(reads paths <<< "$paths")
	data=$(readlink -f "$data" || echo "$data")
	copies=$data.update-copies
}

# A process and those it comes from.
lineage() {
	local pid=$1
	while [ "${pid:-0}" -gt 1 ]; do
		printf '%s ' "$pid"
		pid=$(ps -o ppid= -p "$pid" 2> /dev/null | tr -d ' ') || return 0
	done
}
# Whether this shell is one of Pi's own, as a chat's is: stopping Pi would end it.
from_pi() {
	local of_pi pid
	of_pi=" $(status_of pid) $(status_of supervisor) $(status_of workers) "
	for pid in $(lineage $$); do [[ $of_pi != *" $pid "* ]] || return 0; done
	return 1
}
# The unit of systemd that runs Pi, or nothing: the service that holds Pi's server itself, as the server's control group
# says, and whose main process is the server or one that it comes from. $1: whose units, `--user` or `--system`.
unit_of_pi() {
	command -v systemctl > /dev/null || return 0
	local server name main
	server=$(status_of pid)
	# A service has no terminal: a Pi that has one was started by hand, also where the terminal is itself a unit.
	[[ $(ps -o tty= -p "$server" 2> /dev/null) == *'?'* ]] || return 0
	# The innermost unit. A terminal's or a login's is a `.scope`, and `user@….service` is all of a user's systemd.
	name=$(ps -ww -o cgroup= -p "$server" 2> /dev/null | grep -oE '[^/]+\.(service|scope)' | tail -n 1) || true
	[[ $name == *.service && $name != user@*.service ]] || return 0
	main=$(systemctl "$1" show -p MainPID --value "$name" 2> /dev/null) || return 0
	if [ "${main:-0}" -gt 1 ] && [[ " $(lineage "$server") " == *" $main "* ]]; then echo "$name"; fi
}
# The user's unit that runs Pi: the one given, else the one found.
find_service() {
	if [ -n "${PI_ROAM_SERVICE:-}" ]; then
		echo "${PI_ROAM_SERVICE%.service}.service"
	else
		unit_of_pi --user
	fi
}

# This repository's plugins as Pi has them: `read.ts` says what each line is.
read_source() {
	local said
	found='' follows='' installed='' next='' looked='' why='' state='' state_why='' link='' source=''
	said=$(roam plugin sources --json 2> /dev/null | reads source "$repository") || return 1
	{
		IFS= read -r found; IFS= read -r follows; IFS= read -r installed; IFS= read -r next; IFS= read -r looked
		IFS= read -r why; IFS= read -r state; IFS= read -r state_why; IFS= read -r link; IFS= read -r source
	} <<< "$said" || true
}
# Pi takes what its last look found, and it looks once a day: so it looks again first.
look_for_new() { roam plugin check-updates > /dev/null 2>&1 && read_source; }
# `loaded`, or `missing <that list>`, of this repository's plugins, in the copy Pi runs now.
plugins() {
	local what=$1
	shift
	roam plugin list --json 2> /dev/null | reads "$what" "$data/plugin-sources/$link" "$@"
}

# Who is still at work after the wait goes on after the start, as after any restart of Pi.
wait_for_agents() {
	local until=$((SECONDS + idle_seconds)) busy said=''
	while busy=$(reads busy "$data/server/store.sqlite" 2> /dev/null) && [ "$busy" -gt 0 ] &&
		[ "$SECONDS" -lt "$until" ]; do
		[ -n "$said" ] || say "Waiting until no agent is at work (sessions at work now: $busy)."
		said=yes
		sleep 2
	done
	if [ -z "$busy" ]; then
		say "Pi's sessions can't be read, so this doesn't wait for agents. Who is at work goes on after the start."
	elif [ "$busy" -gt 0 ]; then
		say "Sessions still at work: $busy. They go on after the start."
	fi
}

# The unit whose journal is Pi's log, or nothing where its log is a file. A supervisor writes to that file, also where a
# unit started it: that journal has the start command's own lines only.
find_journal() { [ -n "$(status_of supervisor)" ] || echo "$service"; }
# Only what Pi itself wrote: `-u` would add systemd's own lines, and a log would never be without one.
journal() { journalctl --user "_SYSTEMD_USER_UNIT=$journal_unit" -o cat --no-pager -q "$@" 2> /dev/null; }
# Where the log stands: what comes after this belongs to the next start.
log_mark() {
	if [ -n "$journal_unit" ]; then since=$(date +%s.%6N); else since=$(wc -c 2> /dev/null < "$log" || echo 0); fi
}
log_since() {
	if [ -n "$journal_unit" ]; then journal --since "@$since"; else tail -c "+$((since + 1))" "$log" 2> /dev/null; fi
}
# Whether the log has any line: its last one may be empty, as after an error of several lines.
log_readable() {
	if [ -n "$journal_unit" ]; then [ -n "$(journal -n 1)" ]; else grep -q . "$log" 2> /dev/null; fi
}
# Lines that say that data did not open: such a plugin still counts as loaded. A store that stopped names none.
faults() {
	grep -E '"kind":"(storage_failed|activation_failed|object_failed)"' | grep -E '"kind":"storage_failed"|souliane\.'
}

stop_pi() {
	if [ -n "$service" ]; then
		systemctl --user stop "$service" || return 1
	else
		roam stop --wait 60 > /dev/null 2>&1 || return 1
	fi
	stopped
}
start_pi() {
	# Pi is never started without its data: it would begin anew, with nothing in it.
	[ -e "$data" ] || [ ! -e "$copies/back/$mark" ] || mv "$copies/back" "$data"
	if [ ! -e "$data/server/store.sqlite" ]; then
		say "Pi's data is not in its place ($data), so Pi is not started."
		return 1
	fi
	log_mark
	if [ -n "$service" ]; then
		systemctl --user reset-failed "$service" > /dev/null 2>&1 || true
		systemctl --user start "$service"
	else
		local said
		# What it prints has a sign-in link: only why it failed is shown, without such a line.
		said=$(roam start ${port:+--port "$port"} 2>&1) || {
			say_lines "$said"
			return 1
		}
	fi
}
start_again() { running || start_pi || say "Pi did not start."; }
await_running() {
	local until=$((SECONDS + 120))
	until running; do
		[ "$SECONDS" -lt "$until" ] || return 1
		sleep 1
	done
}

# Why the Pi just started is not good, or nothing. $1: the commit that has to run; `lines`: the log since the start.
wrong_with() {
	local missing
	if faults <<< "$lines" > /dev/null; then
		echo "Its data did not open. From 0.0.5 or older another version comes first: docs/install.md says how, under Update."
	elif ! running; then
		echo "Pi does not run."
	elif ! read_source || [ "$installed" != "$1" ] || [ "$state" != ready ]; then
		echo "Pi does not run $1 of this repository, but ${installed:-nothing}${state_why:+ ($state_why)}."
	elif ! missing=$(plugins missing "$copies/plugins"); then
		echo "Pi did not list its plugins."
	elif [ -n "$missing" ]; then
		echo "Not loaded: $missing."
	elif [ -z "$lines" ]; then
		echo "Pi's log has no line since the start, so nothing says that its data opened."
	fi
}
# Pi answers before its plugins are there, so it is watched for a minute once it answers, and then looked at. Data that
# did not open counts at once; what else is wrong counts after a third look, since one answer can fail to come.
look() {
	local until=$((SECONDS + 120)) answered='' again
	while [ "$SECONDS" -lt "$until" ]; do
		lines=$(log_since) || true
		if faults <<< "$lines" > /dev/null; then break; fi
		if [ -z "$answered" ] && running; then
			answered=yes
			until=$((SECONDS + look_seconds))
		fi
		sleep 1
	done
	for again in 1 2 3; do
		lines=$(log_since) || true
		wrong=$(wrong_with "$1")
		[ -n "$wrong" ] || return 0
		[ "$again" = 3 ] || sleep 3
	done
	return 1
}
