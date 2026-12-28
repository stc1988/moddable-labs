# Wi-Fi setup with the CoreS3 camera

This example needs the CoreS3 shared I²C bus, touch input and camera shutdown changes in `cores3-sdk.patch`. The patch was prepared against Moddable SDK revision `f21265c53`. From this directory, apply it once to your SDK checkout before building.

```sh
git -C "$MODDABLE" apply --check "$PWD/cores3-sdk.patch" &&
git -C "$MODDABLE" apply "$PWD/cores3-sdk.patch"
```

Build and flash from this directory with the ESP-IDF environment active.

```sh
mcconfig -m -p esp32/m5stack_cores3
```

1. On an iPhone running iOS 18 or later, open Passwords, choose Wi-Fi, select a network and tap Show Network QR Code. Use a network available on 2.4 GHz.
2. Center the entire code in the preview. Move the phone back if the camera cannot focus.
3. Check the network name. Press **Connect** at the bottom right or **Cancel** at the bottom left. Release when the bar turns green.
4. After the device acquires an IP address, it saves the network in the Key-Value store and reconnects on the next boot. Tap the screen to disconnect and scan again. A failed attempt leaves the last saved network intact.

The example accepts UTF-8 `WIFI:` codes for WPA/WPA2 Personal and open networks. It does not handle enterprise credentials or Wi-Fi Easy Connect (DPP). Only scan trusted codes. The example stores credentials as JSON in the `camera-wifi-qr` domain under `network` without application-level encryption. The bundled font may not display every SSID.

The camera supplies QVGA RGB565BE frames. The native binding converts them directly into the grayscale buffer of [espressif/quirc](https://components.espressif.com/components/espressif/quirc). Decoding runs synchronously at most once every 300 ms. The manifest raises the XS task's native stack to 32 KiB for the decoder and its scratch space.
