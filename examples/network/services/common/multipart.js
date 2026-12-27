import UUID from "uuid";
import TextEncoder from "text/encoder";
import TextDecoder from "text/decoder";

function quoted(value) {
  if (!value || /["\r\n\\]/.test(value))
    throw new TypeError("Invalid multipart name or filename");
  return `"${value}"`;
}

export function createMultipart(fields, { name, filename, type, data }) {
  if (!type || /[\r\n]/.test(type))
    throw new TypeError("Invalid file content type");
  if (!data?.byteLength) throw new TypeError("Expected a non-empty file");

  const boundary = UUID();
  let header = "";
  for (const [key, value] of Object.entries(fields)) {
    if (value == null) continue;
    const array = Array.isArray(value);
    const field = quoted(array ? `${key}[]` : key);
    for (const item of array ? value : [value])
      header += `--${boundary}\r\nContent-Disposition: form-data; name=${field}\r\n\r\n${item}\r\n`;
  }
  header += `--${boundary}\r\nContent-Disposition: form-data; name=${quoted(name)}; filename=${quoted(filename)}\r\nContent-Type: ${type}\r\n\r\n`;

  const encoder = new TextEncoder();
  // Keep the original buffer and respect byte offsets on typed array views.
  const bytes = ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : new Uint8Array(data);
  const parts = [
    encoder.encode(header),
    bytes,
    encoder.encode(`\r\n--${boundary}--\r\n`),
  ];
  let index = 0;
  let offset = 0;
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    contentLength: parts.reduce((sum, part) => sum + part.byteLength, 0),
    onWritable(capacity) {
      let count = capacity;
      while (count > 0 && index < parts.length) {
        const part = parts[index];
        const chunk = part.subarray(offset, offset + count);
        count = this.write(chunk);
        offset += chunk.byteLength;
        if (offset === part.byteLength) {
          index++;
          offset = 0;
        }
      }
    },
  };
}

export function postMultipart({ host, path, headers, fields, file }) {
  const body = createMultipart(fields, file);
  const decoder = new TextDecoder();
  const chunks = [];
  return new Promise((resolve, reject) => {
    const https = device.network.https.client;
    function fail(error) {
      reject(
        new Error(
          `HTTPS request to ${host} failed: ${error?.message ?? error ?? "connection closed"}`,
          { cause: error },
        ),
      );
    }
    const client = new https.io({ ...https, host, onError: fail });
    let status;
    let statusText;
    try {
      client.request({
        method: "POST",
        path,
        headers: new Map([
          ...headers,
          ["content-type", body.contentType],
          ["content-length", body.contentLength],
        ]),
        onWritable: body.onWritable,
        onHeaders(code, headers, message) {
          status = code;
          statusText = message;
        },
        onReadable(count) {
          if (count)
            chunks.push(decoder.decode(this.read(count), { stream: true }));
        },
        onDone(error) {
          if (error) return fail(error);
          client.close();
          chunks.push(decoder.decode());
          resolve({ status, statusText, body: chunks.join("") });
        },
      });
    } catch (error) {
      client.close();
      reject(error);
    }
  });
}
