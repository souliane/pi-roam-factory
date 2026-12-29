#!/usr/bin/env bash
# Updates this repository's plugins on the Pi of the user who starts it. Pi's data is copied first, and if the new state
# does not run, the old one and that copy come back by themselves. Read it, then run it in a checkout:
#
#   scripts/update/update.sh            says what came of the last update and what would come now, and asks
#   scripts/update/update.sh <commit>   updates to exactly that commit, and asks nothing
#
# Beside it: `pi.sh`, how it asks Pi and systemd, and `read.ts`, how it reads what they say.
#
# It needs a Pi that runs. Where the user's systemd runs Pi, the update runs as a unit of its own, pi-roam-update, so it
# goes on when the shell that started it ends, as a chat's does. Elsewhere it runs in this shell, and not from a chat.
# It goes by Pi alone, never by the state of the checkout it lies in.
#
# From outside: PI_ROAM_DIR, the folder of a Pi that isn't the default one; PI_ROAM_SERVICE, the unit of systemd that
# runs Pi, else it is found. For its tests: PI_ROAM_UPDATE_IDLE, the seconds it waits for agents (3600), and
# PI_ROAM_UPDATE_LOOK, the seconds it looks at the new state (60).
# shellcheck disable=SC2034,SC2154 # some variables are set here and read in pi.sh, others the other way round
set -euo pipefail
shopt -s nullglob
trap '' PIPE

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=/dev/null
. "$here/pi.sh"

repository=github.com/souliane/pi-roam-factory
unit=pi-roam-update.service
# Marks the copy that is put beside the data: data with this in it is that copy, swapped in already.
mark=.update-went-back
idle_seconds=${PI_ROAM_UPDATE_IDLE:-3600}
look_seconds=${PI_ROAM_UPDATE_LOOK:-60}
report='' data='' log='' copies='' since=0 lines='' wrong='' said=''
# What a run that is cut off needs to be known, and what it ended with: kept in $copies/state. `log_file` is `log` for
# the unit's steps, under a name of its own: what an older run noted must not replace what Pi says now.
phase='done' service='' journal_unit='' log_file='' port='' from='' to='' copy='' swap='' code=0

say() {
	printf '%s\n' "$1" 2> /dev/null || true
	[ -z "$report" ] || printf '%s\n' "$1" >> "$report" 2> /dev/null || true
}
die() { say "$1"; exit 1; }
# Pi's log can hold a sign-in link: no line with one is shown.
say_lines() {
	local line
	while IFS= read -r line; do
		[ -z "$line" ] || say "  ${line:0:300}"
	done < <(grep -m 5 -vE 'sign-in|://[^[:space:]]*#' <<< "$1")
}

note() {
	phase=$1
	# A full disk must not stop the run halfway: the last note stays.
	if printf '%s=%q\n' phase "$phase" service "$service" journal_unit "$journal_unit" log_file "$log" port "$port" \
		from "$from" to "$to" copy "$copy" swap "$swap" code "$code" 2> /dev/null > "$copies/state.new"; then
		mv "$copies/state.new" "$copies/state" || true
	fi
}
recall() {
	# shellcheck source=/dev/null
	[ ! -e "$copies/state" ] || . "$copies/state"
}

drop_in() { echo "${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/$service.d/50-pi-roam-update.conf"; }
# Where the two folders can't change places in one step: Pi's service finishes the second move before it starts, also
# when the machine was restarted just then, and doesn't start if that fails.
# shellcheck disable=SC2016 # those names are for the shell that systemd starts
guard_start() {
	mkdir -p "$(dirname "$(drop_in)")" &&
		printf '[Service]\nExecStartPre=/bin/sh -c '\''test -e "$$1" || mv -- "$$2" "$$1"'\'' sh "%s" "%s"\n' \
			"$data" "$copies/back" > "$(drop_in)" &&
		systemctl --user daemon-reload
}
unguard() {
	[ -n "$service" ] && [ -e "$(drop_in)" ] || return 0
	rm -f "$(drop_in)"
	systemctl --user daemon-reload || true
}

# Every end that a run means to have. What failed halfway leaves Pi running, on the old state or the new one.
end() {
	code=$1
	start_again
	note 'done'
	unguard
	rm -f "$copies/lock"
	exit "$code"
}
stop_here() {
	say "$1"
	end 1
}

# Keeps the copy just made and, of the others, the one whose name sorts last. A name is the local time, so the newest
# copy need not sort last.
prune() {
	local others=() each
	for each in "$copies"/[0-9]*[0-9]; do [ "$each" = "$copy" ] || others+=("$each"); done
	for ((each = 0; each < ${#others[@]} - 1; each++)); do rm -rf "${others[each]}"; done
}
# Pi's data, copied while Pi stands. Half a copy is never left.
make_copy() {
	local stamp failed=''
	stamp=$(date +%Y%m%d-%H%M%S)
	while [ -e "$copies/$stamp" ]; do
		sleep 1
		stamp=$(date +%Y%m%d-%H%M%S)
	done
	copy=$copies/$stamp
	note copying
	if ! stop_pi; then
		say "Pi did not stop, so nothing was copied."
		return 1
	fi
	# The mark is for a copy that is put beside the data: data that is copied has none.
	rm -rf "$copies"/*.part "${data:?}/$mark"
	if failed=$(cp -a "$data" "$copy.part" 2>&1) && stopped && sync && mv "$copy.part" "$copy"; then
		prune
		return
	fi
	rm -rf "$copy.part"
	say "The copy failed: is the disk full, or did something start Pi again?"
	say_lines "$failed"
	return 1
}

choose_swap() {
	rm -rf "$copies/probe"
	mkdir -p "$copies/probe/a" "$copies/probe/b"
	if mv --exchange -T "$copies/probe/a" "$copies/probe/b" 2> /dev/null; then swap=exchange; else swap=moves; fi
	rm -rf "$copies/probe"
}
# The copy beside the data and the data change places; the new state's data then lies beside.
swap_in() {
	if [ "$swap" = exchange ]; then
		mv --exchange -T "$copies/back" "$data"
		return
	fi
	mv "$data" "$copies/aside" || return 1
	mv "$copies/back" "$data" || {
		mv "$copies/aside" "$data"
		return 1
	}
}
# The copy is in its place: what the new state left goes, and Pi starts.
gone_back() {
	# The mark goes last: without it, what is left of `back` is taken for the copy that still has to be swapped in.
	rm -rf "$copies/back" "$copies/aside" && rm -f "${data:?}/$mark"
	start_pi || true
	if await_running; then
		read_source || true
		say "Back: Pi runs ${installed:-the old state} again, with the data from before. The copy lies at $copy"
	else
		say "Your data from before is in its place, but Pi did not start. The copy lies at $copy"
	fi
}
# The new state is started afresh and looked at. If it is not good, back it goes. Ends the run.
judge() {
	note looking
	# Also where Pi does not restart, nothing from before counts.
	log_mark
	{ stop_pi && start_pi; } || say "Pi did not restart."
	if look "$to"; then
		say "Updated: Pi runs $to, this repository's plugins are loaded and their data opened."
		say "The copy from before lies at $copy"
		end 0
	fi
	say "The update failed. $wrong"
	say_lines "$said"
	say_lines "$(faults <<< "$lines"; grep -A 2 plugin_failed <<< "$lines" || true)"
	go_back
	end 1
}
# The old state and the copy, back. The copy is put beside the data first and then swapped in, so the data is never half
# there. If this fails too, nothing more is tried.
go_back() {
	local safe="Your data from before is safe at $copy" failed=''
	note returning
	if ! stop_pi; then
		start_again
		stop_here "Pi did not stop, so nothing more is tried. $safe"
	fi
	rm -rf "$copies/back" "$copies/aside"
	if ! { failed=$(cp -a "$copy" "$copies/back" 2>&1) && : > "$copies/back/$mark" && sync; }; then
		rm -rf "$copies/back"
		say_lines "$failed"
		start_again
		stop_here "Going back failed: is there no room for the copy beside the data? Nothing more is tried. $safe"
	fi
	note swapping
	if ! swap_in; then
		start_again
		stop_here "Going back failed: the two folders did not change places. $safe"
	fi
	gone_back
}

cut_in_the_swap() {
	if [ -e "$data/$mark" ] || [ ! -e "$copies/back" ]; then
		gone_back
		return
	fi
	if [ -e "$copies/aside" ] || [ ! -e "$data" ]; then
		# Between the two moves. A Pi started without its data is stopped, and what it made is kept, out of the way.
		stop_pi || true
		[ ! -e "$data" ] || mv "$data" "$copies/stray-$(date +%Y%m%d-%H%M%S)"
		mv "$copies/back" "$data" && gone_back
		return
	fi
	if [ "$1" = now ] && stop_pi && swap_in; then
		gone_back
		return
	fi
	say "The update was cut off while it went back. Pi runs the new state. The copy from before lies at $copy"
}
# After a run that was cut off: Pi gets its data back in its place and runs again. `now` is the step right after the run,
# which also finishes what was under way. `later` is another call, which puts nothing over what Pi wrote since.
recover() {
	local cut="The update was cut off"
	case $phase in
		'done') ;;
		waiting | copying)
			rm -rf "$copies"/*.part
			say "$cut before anything changed."
			;;
		updating | looking)
			if [ "$1" = now ]; then
				say "$cut after it had begun, so what runs now is looked at."
				judge
			else
				say "$cut after it had begun, and nobody has looked at what runs now. The copy from before lies at $copy"
			fi
			;;
		returning)
			if [ "$1" = now ]; then go_back; else say "$cut before it went back. The copy from before lies at $copy"; fi
			;;
		swapping) cut_in_the_swap "$1" ;;
	esac
	start_again
	note 'done'
	unguard
}

# Before anything changes: what an update needs, or it ends here.
get_ready() {
	wait_for_agents
	look_for_new || stop_here "Pi could not look for what is new. Nothing was changed."
	[ "$next" = "$to" ] ||
		stop_here "An update would bring ${next:-nothing} by now, not $to. Nothing was changed. Look again."
	log_readable || stop_here "Pi's log can't be read, so nobody could see whether its data opened. Nothing was changed."
	plugins loaded > "$copies/plugins" || stop_here "Pi did not list its plugins. Nothing was changed."
	[ "$(reads one-disk "$data")" = true ] ||
		stop_here "Pi's data folder is a disk of its own, so a copy can't change places with it: update by hand."
	choose_swap
	if [ "$swap" = moves ] && [ -n "$service" ] && ! guard_start; then
		stop_here "The step before Pi's start could not be written. Nothing was changed."
	fi
}
do_update() {
	get_ready
	if ! make_copy; then
		start_again
		stop_here "Nothing was changed."
	fi
	say "Pi's data from before is copied to $copy"
	note updating
	# A slow start makes `pi-roam start` give up while Pi still comes: its answer counts.
	start_pi || true
	await_running || stop_here "Pi did not start again after the copy. Nothing was changed: start it."
	{ look_for_new && [ "$next" = "$to" ]; } ||
		stop_here "An update would bring ${next:-nothing} by now, not $to. Nothing was changed. Look again."
	# Neither what it says nor how it ends counts: what runs after the start does.
	said=$(roam plugin update "$source" 2>&1) || true
	judge
}

unit_at_work() {
	case $(systemctl --user is-active "$unit" 2> /dev/null) in active | activating | deactivating | reloading) return 0 ;; esac
	return 1
}
other_at_work() {
	local pid
	! unit_at_work || return 0
	pid=$(readlink "$copies/lock" 2> /dev/null) && [[ $(ps -o args= -p "$pid" 2> /dev/null) == *update.sh* ]]
}
# What came of the last run, first: a chat that started one was cut off when Pi stopped. $1: the commit that was named,
# or nothing; only then is it told.
last_run() {
	if other_at_work; then
		[ ! -s "$copies/report" ] || cat "$copies/report"
		die "An update is at work already, so nothing is done. Once it has ended, this says what came of it."
	fi
	[ -s "$copies/report" ] || return 0
	recall
	if [ "$phase" != 'done' ]; then
		ln -sfn $$ "$copies/lock"
		report=$copies/report
		recover later > /dev/null
		report=''
		rm -f "$copies/lock"
	fi
	[ -z "$1" ] || return 0
	say "The last update:"
	cat "$copies/report"
	say ""
}

# Says what would come and asks, unless the commit was named. Ends here unless there is a yes for exactly one commit.
propose() {
	local asked=$1 yes=''
	look_for_new || die "Pi could not look for what is new."
	[ "$found" = found ] || die "Pi has no plugins from https://$repository: docs/install.md says how to install them."
	[ "$follows" = follows ] || die "You installed a certain commit or tag (now $installed), so it stays that one: remove \
the source on Pi's Plugins page and install the other. What the plugin stored stays either way. Nothing was changed."
	[ "$looked" != failed ] || die "Pi could not look for what is new: $why"
	[ -n "$looked" ] || die "Pi did not look for what is new${state_why:+: $state_why}. Its Plugins page says more."
	if [ -n "$asked" ] && [[ $installed == "$asked"* ]]; then
		say "Pi runs $installed already."
		exit 0
	fi
	if [ -z "$next" ]; then
		[ -z "$asked" ] || die "Nothing newer than $installed is there, so not $asked either. Nothing was changed."
		say "Nothing newer: Pi runs $installed."
		exit 0
	fi
	say "Installed:    $installed"
	say "Would come:   $next"
	say "What is new:  https://$repository/compare/$installed...$next"
	say "Pi stops, its data is copied, then the new state comes. If that doesn't run, the old one comes back with the \
copy: what people wrote in Pi after the copy is lost then."
	[ -n "$service" ] ||
		say "Pi is no service of systemd: the update runs in this shell, so keep it open. It can't be run from a chat."
	if [ -n "$asked" ]; then
		[[ $next == "$asked"* ]] || die "That is not $asked, so nothing was changed. Look again: $0"
	else
		printf 'Update to %s? [y/N] ' "${next:0:7}"
		read -r yes || echo
		if [[ $yes != [yY] && $yes != [yY][eE][sS] ]]; then
			say "Nothing was changed. For exactly this, later: $0 $next"
			exit 0
		fi
	fi
	from=$installed to=$next
}

start_unit() {
	local setenv=("--setenv=PATH=$PATH") name
	# systemd would read these signs in a command its own way.
	[[ $copies != *[\$%\"\'\\]* ]] || die "The path $copies has a sign that systemd would change: update by hand."
	# The unit runs a copy: the checkout may change meanwhile. A package.json further up must not make read.ts another
	# kind of module.
	cp "$here/update.sh" "$here/pi.sh" "$here/read.ts" "$copies/"
	echo '{"type":"module"}' > "$copies/package.json"
	for name in PI_ROAM_DIR PI_ROAM_UPDATE_IDLE PI_ROAM_UPDATE_LOOK XDG_CONFIG_HOME XDG_DATA_HOME XDG_STATE_HOME \
		XDG_CACHE_HOME; do
		[ -z "${!name:-}" ] || setenv+=("--setenv=$name=${!name}")
	done
	systemctl --user reset-failed "$unit" > /dev/null 2>&1 || true
	# ExecStopPost runs however the script ended. It may copy all of Pi's data, so nothing limits its time.
	systemd-run --user --quiet --collect --unit="$unit" "${setenv[@]}" --property=TimeoutStopSec=infinity \
		--property="ExecStopPost=/bin/bash \"$copies/update.sh\" --after \"$copies\"" \
		/bin/bash "$copies/update.sh" --run "$copies" || {
		note 'done'
		rm -f "$copies/lock"
		die "systemd did not start the update. Nothing was changed."
	}
}
follow() {
	tail -n +1 -f "$report" &
	local tail=$!
	while unit_at_work; do sleep 1; done
	sleep 1
	kill "$tail" 2> /dev/null || true
	recall
	exit "$code"
}
after_this_shell() {
	set +e
	trap '' INT TERM HUP
	recall
	[ "$phase" = 'done' ] || recover now
	rm -f "$copies/lock"
}
begin() {
	# The copies hold all that Pi's data holds, sign-ins too.
	mkdir -p "$copies"
	chmod 700 "$copies"
	ln -s $$ "$copies/lock" 2> /dev/null || {
		! other_at_work || die "An update is at work already, so nothing is done."
		ln -sfn $$ "$copies/lock"
	}
	port=$(status_of port)
	echo "Update of $(date '+%Y-%m-%d %H:%M'), from $from to $to." > "$copies/report"
	code=1
	note waiting
	if [ -z "$service" ]; then
		report=$copies/report
		trap after_this_shell EXIT
		trap 'exit 1' INT TERM HUP
		do_update
	else
		start_unit
		echo "It goes on by itself, as $unit: Pi stops once no agent is at work, after an hour at the latest."
		echo "Once Pi is back, this says what came of it: $0"
		report=$copies/report
		# An agent's terminal that waited here would keep the agent at work, and the update would wait for it.
		if [ -t 1 ] && ! from_pi; then follow; fi
	fi
}

# The unit's two steps: the update, and what runs after it however it ended.
in_the_unit() {
	find_tools
	copies=$2 data=${2%.update-copies} report=$2/report
	recall
	log=$log_file
	ln -sfn $$ "$copies/lock"
	if [ "$1" = --run ]; then
		do_update
	else
		# Whatever fails on the way, Pi is to run at the end of it.
		set +e
		recover now
		rm -f "$copies/lock"
	fi
}

main() {
	if [[ ${1:-} == --run || ${1:-} == --after ]]; then
		in_the_unit "$@"
		return
	fi
	local asked
	asked=$(printf '%s' "${1:-}" | tr 'A-F' 'a-f')
	[[ $# -le 1 && $asked =~ ^([0-9a-f]{7,40})?$ ]] ||
		die "Run it as $0, or as $0 <commit> with at least 7 characters of the commit."
	find_tools
	locate_pi
	last_run "$asked"
	running || die "Pi is not running. Start it, then run this again."
	service=$(find_service)
	journal_unit=$(find_journal)
	# Stopped by `pi-roam`, it would come back at once, or else run outside its unit afterwards.
	[ -n "$service" ] || [ -z "$(unit_of_pi --system)" ] ||
		die "Pi is a service of the whole system, which this can't stop or start: update it by hand."
	if [ -z "$service" ] && from_pi; then
		die "Pi is no service of systemd, so this can't be run from a chat: stopping Pi would end it. Use a terminal."
	fi
	propose "$asked"
	begin
}
main "$@"
