function pad2(value) {
  return String(value).padStart(2, "0");
}

function mediaFileName(deviceName, extension, date = new Date()) {
  const slug =
    String(deviceName ?? "")
      .trim()
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "Device";
  const stamp = [
    date.getFullYear(),
    pad2(date.getMonth() + 1),
    pad2(date.getDate()),
    pad2(date.getHours()),
    pad2(date.getMinutes()),
    pad2(date.getSeconds())
  ].join("-");
  return `${slug}-${stamp}.${extension}`;
}

export function screenshotFileName(deviceName, date = new Date()) {
  return mediaFileName(deviceName, "png", date);
}

export function recordingFileName(deviceName, date = new Date()) {
  return mediaFileName(deviceName, "mp4", date);
}
