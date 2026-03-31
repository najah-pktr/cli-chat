const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

let users = []; // { id, username, color, line, buffer }
let nextLine = 1;

const USER_COLORS = ["#FF6B6B","#FFD93D","#6BCB77","#4D96FF","#FF6FC8","#C77DFF","#00C9A7","#FFA552"];

function getColor(index) {
  return USER_COLORS[index % USER_COLORS.length];
}

function broadcastUserList() {
  io.emit("user list", users.map(u => ({
    line: u.line,
    username: u.username,
    color: u.color,
    buffer: u.buffer
  })));
}

io.on("connection", (socket) => {
  console.log(`[+] connected: ${socket.id}`);

  socket.on("set username", (username) => {
    const line = nextLine++;
    socket.username = username;
    socket.color = getColor(users.length);
    socket.line = line;
    socket.buffer = "";
    users.push(socket);

    socket.emit("your line", line);
    broadcastUserList();
    console.log(`[+] ${username} joined on line ${line}`);
  });

  socket.on("update line", (buffer) => {
    socket.buffer = buffer;
    io.emit("update line", {
      line: socket.line,
      username: socket.username,
      color: socket.color,
      buffer
    });
  });

  socket.on("delete line", () => {
    socket.buffer = "";
    io.emit("delete line", socket.line);
  });

  socket.on("disconnect", () => {
    console.log(`[-] ${socket.username || socket.id} left`);
    users = users.filter(u => u.id !== socket.id);
    broadcastUserList();
  });
});

app.get("/", (req, res) => {
  res.send(`TalkDH server is running. ${users.length} user(s) online.`);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`TalkDH server on :${PORT}`));