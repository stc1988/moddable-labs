export default class MockSocket {
  static current;
  bufferedAmount = 0;
  messages = [];

  constructor(options) {
    MockSocket.current = this;
    this.options = options;
  }

  send(data) {
    this.messages.push(JSON.parse(data));
  }

  receive(event) {
    this.onmessage({ data: JSON.stringify(event) });
  }

  close() {
    this.closed = true;
  }
}
