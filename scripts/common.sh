# common.sh: the locations every script uses. Each can be set in the environment; the defaults keep everything
# under work/ next to scripts/.
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
: "${AR121_WORK:=$HERE/../work}"
mkdir -p "$AR121_WORK" && AR121_WORK=$(cd "$AR121_WORK" && pwd)
: "${AR_REPO:=$AR121_WORK/autoresearch-infra}"     # the benchmark's data repository, at d8cd23c
: "${AR_PREFIX:=$AR121_WORK/bench}"               # its baseline tree and Python environment (ar-native-setup.sh)
: "${AR121_RESULTS:=$AR121_WORK/results}"         # one directory per search or evaluator run
: "${PENGUIN_GATEWAY_ENV:=$HOME/.config/penguin-gateway.env}"   # PENGUIN_GATEWAY_API_KEY=<key>, read by bcomp-121.sh
PENGUIN=$AR121_WORK/ph/node_modules/.bin/penguin
export AR_REPO AR_PREFIX AR121_WORK AR121_RESULTS CUDA_DEVICE_ORDER=PCI_BUS_ID   # GPU numbers as nvidia-smi shows them
