#!/bin/sh
set -eu
export HERDR_APP_HOME=$1
address=$2
case "$address" in *[!a-zA-Z0-9_./-]*|'') exit 2 ;; esac
open -a Herdr
exec "$3" do agent.focus "{\"terminal\":\"$address\"}"
