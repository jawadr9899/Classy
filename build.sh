echo "Getting Bun..."
curl -fsSL https://bun.sh | bash

echo "Loading ENV into current session..."
export BUN_INSTALL="$HOME/.bun"
export PATH="$BUN_INSTALL/bin:$PATH"

echo 'Installing dependencies...'
bun install
echo 'Building & Finalizing...'
bun run zip:all
