// Only publish the class UI and its assets. The activity template is served by the API.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const dist = path.join(root, "dist");
fs.mkdirSync(dist, {recursive: true});
for (const file of fs.readdirSync(root)) {
  if (["assets", "cards", "fonts", "vendor", "slides"].includes(file) ||
      (/\.(html|css|js)$/.test(file) && file !== "job.html")) {
    fs.cpSync(path.join(root, file), path.join(dist, file), {recursive: true});
  }
}
