const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;

class BoundedUtf8 {
  bytes = 0;
  chunks = [];

  push(chunk) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    this.bytes += buffer.length;
    if (this.bytes > MAX_OUTPUT_BYTES) throw Error('采集数据过大');
    if (buffer.length) this.chunks.push(buffer);
  }

  finish() {
    return Buffer.concat(this.chunks, this.bytes).toString('utf8');
  }
}

function parseMetrics(text, invalidMessage = '服务器返回的数据格式无效') {
  try {
    const data = JSON.parse(text);
    if (!Array.isArray(data.gpus) || !Array.isArray(data.processes) || !Number.isFinite(data.cpu_percent)) throw Error();
    return data;
  } catch {
    throw Error(invalidMessage);
  }
}

module.exports = {BoundedUtf8, parseMetrics};
