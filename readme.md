# TalkDH

Real-time terminal chat. Everyone types on their own line. Live.

```
npx talkdh
```

Built by [NajahCreates](https://github.com/najah-pktr) · Inspired by Talkomatic

## Usage

```bash
npx talkdh
# or
npm install -g talkdh && talkdh
```

## Controls

| Key | Action |
|-----|--------|
| Type | Write on your line |
| `Enter` | Commit message |
| `↑` | Load your last message back for editing |
| `Delete` | Clear your line |
| `Ctrl+C` | Quit |

## Self-hosting

Clone the repo and deploy `index.js` to Railway, Render, or any Node host.  
Then set the `TALKDH_SERVER` env variable before running the client:

```bash
TALKDH_SERVER=https://your-server.up.railway.app npx talkdh
```