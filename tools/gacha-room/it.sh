# it.sh <width> <samples> <names a,b,c> : one Blender for the whole list
cd "$(dirname "$0")"; B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"; D="$(cygpath -m "$PWD")"
"$B" -b --factory-startup -P items.py -- $1 $2 "$D/it" $3 > "it-${3%%,*}.log" 2>&1; grep -E "^ITEM|Error" -A8 "it-${3%%,*}.log" | grep -vE "Fra:|Saved|^$|cycles|render  " | cut -c1-220
