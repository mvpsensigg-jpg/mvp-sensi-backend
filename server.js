
const http = require("http");

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");

  if (req.url === "/") {
    res.end(JSON.stringify({
      app: "MVP SENSI",
      status: "online"
    }));
  } else if (req.url === "/api/status") {
    res.end(JSON.stringify({
      status: "working"
    }));
  } else {
    res.writeHead(404);
    res.end(JSON.stringify({
      error: "Not Found"
    }));
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("MVP SENSI server running on " + PORT);
});
