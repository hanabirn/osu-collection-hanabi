# r.sh <width> <samples> <suffix> room...: renders rooms, two at a time
cd "$(dirname "$0")"; B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"; D="$(cygpath -m "$PWD")"; W=$1; S=$2; X=$3; shift 3
one(){ s=$SECONDS; "$B" -b --factory-startup -P rooms.py -- $W $S "$D/${1/:/-}$X.png" $1 > ${1/:/-}.log 2>&1; echo "$1 $((SECONDS-s))s $(grep -E 'Error|error:' ${1/:/-}.log | head -3)"; }
export -f one; export B D W S X; printf '%s\n' "$@" | xargs -P 2 -I{} bash -c 'one {}'
