const http = require("http");

const PORT = Number(process.env.PORT) || 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("OK");
});

server.listen(PORT, () => {
  console.log(`[HEALTH] Port ${PORT} dinleniyor`);
});

module.exports = server;