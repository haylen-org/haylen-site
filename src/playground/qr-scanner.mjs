import { BarcodeDetector } from 'qr/decode.js';

export class QrScanner {
  constructor(video) {
    this.video = video;
    this.detector = new BarcodeDetector({ formats: ['qr_code'] });
    this.session = 0;
  }

  stop() {
    this.session++;
    clearTimeout(this.timer);
    this.video.srcObject?.getTracks().forEach((track) => track.stop());
    this.video.srcObject = null;
  }

  async start({ ready, found, failed }) {
    this.stop();
    const session = this.session;
    const fail = (message) => {
      if (session !== this.session) return;
      this.stop();
      failed(message);
    };

    if (!navigator.mediaDevices?.getUserMedia) {
      fail('Camera access requires a browser with camera support and a secure connection.');
      return;
    }

    try {
      const video = { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video });
      if (session !== this.session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      this.video.srcObject = stream;
      const track = stream.getVideoTracks()[0];
      track.addEventListener('ended', () => fail('The camera disconnected. Scan again or enter the URL.'));
      await this.video.play();
      if (session !== this.session) return;
      ready();

      const read = async () => {
        try {
          const [code] = await this.detector.detect(this.video);
          if (session !== this.session) return;
          if (code) {
            this.stop();
            found(code.rawValue);
          } else {
            this.timer = setTimeout(read, 180);
          }
        } catch {
          fail('Could not read the camera. Scan again or enter the URL.');
        }
      };
      await read();
    } catch (error) {
      const messages = {
        NotAllowedError: 'Camera access was denied. Allow it in your browser or enter the URL.',
        NotFoundError: 'No camera was found. Enter the URL to open the project.',
        NotReadableError: 'The camera is unavailable. Close apps using it or enter the URL.',
      };
      fail(messages[error.name] ?? 'Could not open the camera. Scan again or enter the URL.');
    }
  }
}
