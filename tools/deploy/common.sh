# Sourced by the tools/deploy scripts. Override any of these from the environment.
PI=${PI:-piserve}                                        # ssh host
PI_DIR=${PI_DIR:-'~/work/girls_gamiefied_routine'}       # the checkout on the Pi (expanded there)
PI_PORT=${PI_PORT:-8282}                                 # FRONTEND_PORT in the Pi's .env
BACKEND=${BACKEND:-girls_gamiefied_routine-backend-1}    # the backend container on the Pi
BACKUPS=${BACKUPS:-$HOME/ggr-backups}                    # off-Pi backups, outside the repo
REPO=nkyriazis/girls_gamiefied_routine
IMAGE=ghcr.io/nkyriazis/routine-backend

pi() { ssh "$PI" "cd $PI_DIR && $1" < /dev/null; }
# What the Pi runs, as the full commit its backend image was built from
pi_build() {
  local b; b=$(pi "docker inspect $BACKEND --format '{{range .Config.Env}}{{println .}}{{end}}'" | sed -n 's/^BUILD_ID=//p')
  # Images from before #147 carry no BUILD_ID: then the checkout's HEAD is the best guess, and the owner should know
  [ -n "$b" ] || { echo "⛔ the Pi's backend has no BUILD_ID (an image from before #147): ask the owner which commit it runs" >&2; return 1; }
  echo "$b"
}
