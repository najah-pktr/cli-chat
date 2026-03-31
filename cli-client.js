#!/usr/bin/env node

const readline = require("readline");
const { io } = require("socket.io-client");
const chalk = require("chalk");

// ─── Config ───────────────────────────────────────────────────────────────────
const SERVER_URL = process.env.TALKDH_SERVER || "https://talkdhcli.onrender.com";
const VERSION = "1.0.0";

// ─── Terminal utils ───────────────────────────────────────────────────────────
const W = () => process.stdout.columns || 80;
const H = () => process.stdout.rows || 24;

function move(row, col)  { process.stdout.write(`\x1b[${row};${col}H`); }
function clearLine(row)  { move(row, 1); process.stdout.write("\x1b[2K"); }
function clearScreen()   { process.stdout.write("\x1b[2J\x1b[H"); }
function hideCursor()    { process.stdout.write("\x1b[?25l"); }
function showCursor()    { process.stdout.write("\x1b[?25h"); }
function saveCursor()    { process.stdout.write("\x1b[s"); }
function restoreCursor() { process.stdout.write("\x1b[u"); }

// ─── Theme ────────────────────────────────────────────────────────────────────
const theme = {
  border:    (s) => chalk.hex("#444444")(s),
  accent:    (s) => chalk.hex("#00FF9F")(s),
  dim:       (s) => chalk.hex("#555555")(s),
  label:     (s) => chalk.hex("#AAAAAA")(s),
  error:     (s) => chalk.hex("#FF4F4F")(s),
  info:      (s) => chalk.hex("#4FC3F7")(s),
  you:       (s) => chalk.hex("#00FF9F").bold(s),
  title:     (s) => chalk.hex("#00FF9F").bold(s),
  subtitle:  (s) => chalk.hex("#888888")(s),
};

const USER_COLORS = ["#FF6B6B","#FFD93D","#6BCB77","#4D96FF","#FF6FC8","#C77DFF","#00C9A7","#FFA552"];

// ─── Layout constants (computed at runtime) ───────────────────────────────────
const HEADER_ROWS  = 5;   // logo + border + status
const FOOTER_ROWS  = 3;   // divider + input row + hint
const MIN_CHAT_ROWS = 3;

function chatAreaStart() { return HEADER_ROWS + 1; }
function chatAreaEnd()   { return H() - FOOTER_ROWS; }
function chatAreaRows()  { return Math.max(MIN_CHAT_ROWS, chatAreaEnd() - chatAreaStart() + 1); }
function inputRow()      { return H() - 1; }
function hintRow()       { return H(); }

// ─── State ────────────────────────────────────────────────────────────────────
let username    = "";
let lineNumber  = undefined;
let lineBuffer  = "";
let usersLines  = [];   // [{ line, username, color, buffer }]
let connected   = false;
let statusMsg   = "Connecting...";

// ─── Draw functions ───────────────────────────────────────────────────────────
function hLine(char = "─") {
  return char.repeat(W());
}

function drawHeader() {
  const w = W();

  // Row 1: top border
  move(1, 1);
  process.stdout.write(theme.border("┌" + "─".repeat(w - 2) + "┐"));

  // Row 2: logo line
  const logo  = " TALKDH ";
  const ver   = ` v${VERSION} `;
  const statusLabel = connected
    ? theme.accent("● LIVE")
    : theme.error("○ OFFLINE");
  const inner = w - 2;
  const left  = theme.title(logo) + theme.dim(ver);
  const leftLen = logo.length + ver.length;
  const statusRaw = connected ? "● LIVE" : "○ OFFLINE";
  const gap   = inner - leftLen - statusRaw.length - 1;
  move(2, 1);
  process.stdout.write(
    theme.border("│") +
    left +
    " ".repeat(Math.max(0, gap)) +
    statusLabel +
    " " +
    theme.border("│")
  );

  // Row 3: subtitle
  const sub = username
    ? `  Chatting as ${theme.you(username)}`
    : "  Real-time terminal chat";
  const subRaw = username ? `  Chatting as ${username}` : "  Real-time terminal chat";
  const subPad = " ".repeat(Math.max(0, inner - subRaw.length));
  move(3, 1);
  process.stdout.write(theme.border("│") + sub + subPad + theme.border("│"));

  // Row 4: divider
  move(4, 1);
  process.stdout.write(theme.border("├" + "─".repeat(w - 2) + "┤"));

  // Row 5: column headers
  const col1 = "  USER";
  const col2 = "MESSAGE";
  const col1Len = 12;
  const headerLine = theme.dim(col1.padEnd(col1Len)) + theme.dim("│ ") + theme.dim(col2);
  const headerPad  = " ".repeat(Math.max(0, inner - col1Len - 2 - col2.length));
  move(5, 1);
  process.stdout.write(theme.border("│") + headerLine + headerPad + theme.border("│"));

  // Row 6: header/chat divider
  move(6, 1);
  process.stdout.write(theme.border("├" + "─".repeat(col1Len) + "┬" + "─".repeat(w - col1Len - 3) + "┤"));
}

function drawFooter() {
  const w    = W();
  const inner = w - 2;
  const divRow = H() - FOOTER_ROWS + 1;

  // divider above input
  move(divRow, 1);
  process.stdout.write(theme.border("├" + "─".repeat(W() - 2) + "┤"));

  // input row
  const prompt = theme.accent(" ❯ ");
  const promptRaw = " ❯ ";
  const buf    = chalk.white(lineBuffer);
  const bufPad = " ".repeat(Math.max(0, inner - promptRaw.length - lineBuffer.length));
  move(inputRow(), 1);
  process.stdout.write(theme.border("│") + prompt + buf + bufPad + theme.border("│"));

  // hint row
  const hints = "  ↑ edit your line   DEL clear   CTRL+C quit";
  const hintPad = " ".repeat(Math.max(0, inner - hints.length));
  move(hintRow(), 1);
  process.stdout.write(theme.border("└") + theme.dim(hints) + theme.dim(hintPad) + theme.border("┘"));
}

function drawChatLines() {
  const w       = W();
  const inner   = w - 2;
  const col1Len = 12;
  const start   = chatAreaStart();
  const rows    = chatAreaRows();

  // Render up to `rows` users, one per row
  for (let i = 0; i < rows; i++) {
    const row  = start + i;
    const user = usersLines[i];

    move(row, 1);
    if (user) {
      const isYou      = user.line === lineNumber;
      const nameRaw    = (isYou ? "▶ " : "  ") + user.username;
      const nameTrunc  = nameRaw.slice(0, col1Len - 1).padEnd(col1Len - 1);
      const nameColored = isYou
        ? theme.you(nameTrunc)
        : chalk.hex(user.color)(nameTrunc);
      const msg        = user.buffer || theme.dim("...");
      const msgRaw     = user.buffer || "...";
      const msgTrunc   = msgRaw.slice(0, inner - col1Len - 3);
      const msgColored = user.buffer
        ? chalk.hex(user.color)(msgTrunc)
        : theme.dim("...");
      const msgPad = " ".repeat(Math.max(0, inner - col1Len - 2 - msgTrunc.length));

      process.stdout.write(
        theme.border("│") +
        nameColored + " " +
        theme.border("│") + " " +
        msgColored +
        msgPad +
        theme.border("│")
      );
    } else {
      // empty row
      process.stdout.write(
        theme.border("│") +
        " ".repeat(col1Len) +
        theme.border("│") +
        " ".repeat(inner - col1Len - 1) +
        theme.border("│")
      );
    }
  }
}

function renderAll() {
  hideCursor();
  drawHeader();
  drawChatLines();
  drawFooter();
  // place cursor in input row after prompt
  move(inputRow(), 5 + lineBuffer.length);
  showCursor();
}

// ─── Welcome splash ───────────────────────────────────────────────────────────
function drawWelcome() {
  clearScreen();
  hideCursor();
  const w = W();
  const lines = [
    "",
    theme.border("  ┌─────────────────────────────────┐"),
    theme.border("  │") + theme.title("   ████████╗ █████╗ ██╗     ██╗  ██╗") + theme.border(" │"),
    theme.border("  │") + theme.title("      ██╔══╝██╔══██╗██║     ██║ ██╔╝") + theme.border(" │"),
    theme.border("  │") + theme.title("      ██║   ███████║██║     █████╔╝ ") + theme.border(" │"),
    theme.border("  │") + theme.title("      ██║   ██╔══██║██║     ██╔═██╗ ") + theme.border(" │"),
    theme.border("  │") + theme.title("      ██║   ██║  ██║███████╗██║  ██╗") + theme.border(" │"),
    theme.border("  │") + theme.title("      ╚═╝   ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝") + theme.border("│"),
    theme.border("  │") + theme.dim("      Real-time terminal chat        ") + theme.border(" │"),
    theme.border("  └─────────────────────────────────┘"),
    "",
    theme.dim("  by NajahCreates · github.com/najah-pktr"),
    "",
  ];
  lines.forEach((l, i) => { move(i + 2, 1); process.stdout.write(l); });
  showCursor();
}

// ─── Socket ───────────────────────────────────────────────────────────────────
const socket = io(SERVER_URL, { transports: ["websocket"] });

socket.on("connect", () => {
  connected = true;
  statusMsg = "Connected";
  if (lineNumber !== undefined) renderAll();
});

socket.on("disconnect", () => {
  connected = false;
  statusMsg = "Disconnected — reconnecting...";
  renderAll();
});

socket.on("connect_error", () => {
  connected = false;
  statusMsg = "Cannot reach server";
});

socket.on("your line", (num) => {
  lineNumber = num;
  clearScreen();
  renderAll();
});

socket.on("update line", (data) => {
  const existing = usersLines.find(u => u.line === data.line);
  if (!existing) {
    usersLines.push({ line: data.line, username: data.username, color: data.color, buffer: data.buffer });
  } else {
    existing.buffer = data.buffer;
  }
  renderAll();
});

socket.on("delete line", (lineNum) => {
  usersLines = usersLines.filter(u => u.line !== lineNum);
  renderAll();
});

socket.on("user list", (list) => {
  usersLines = list.map(u => ({ ...u }));
  renderAll();
});

// ─── Input ────────────────────────────────────────────────────────────────────
drawWelcome();

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: "" });

// Ask username right on the welcome screen
move(14, 1);
process.stdout.write(theme.accent("  Your name: "));
showCursor();

rl.question("", (name) => {
  username = name.trim() || "anon";
  socket.emit("set username", username);
  rl.close();

  // Boot keypress mode
  readline.emitKeypressEvents(process.stdin);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);

  process.stdin.on("keypress", (str, key) => {
    if (!lineNumber) return;

    if (key.ctrl && key.name === "c") {
      cleanup();
      process.exit(0);
    } else if (key.name === "return") {
      socket.emit("update line", lineBuffer);
      lineBuffer = "";
    } else if (key.name === "backspace") {
      lineBuffer = lineBuffer.slice(0, -1);
    } else if (key.name === "delete") {
      lineBuffer = "";
      socket.emit("delete line");
    } else if (key.name === "up") {
      const myLine = usersLines.find(u => u.line === lineNumber);
      if (myLine) lineBuffer = myLine.buffer;
    } else if (!key.ctrl && !key.meta && str && str.length === 1) {
      lineBuffer += str;
    }

    renderAll();
  });
});

// ─── Cleanup ──────────────────────────────────────────────────────────────────
function cleanup() {
  showCursor();
  clearScreen();
  move(1, 1);
  process.stdout.write(theme.accent("  bye! 👋\n\n"));
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  socket.disconnect();
}

process.on("exit",   cleanup);
process.on("SIGINT", () => { cleanup(); process.exit(0); });
process.on("SIGTERM",() => { cleanup(); process.exit(0); });

// Re-render on terminal resize
process.stdout.on("resize", () => {
  clearScreen();
  renderAll();
});
