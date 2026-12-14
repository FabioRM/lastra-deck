# Test fixtures

`service-deadlines-key.pem` and `service-deadlines-cert.pem` are a throwaway self-signed key pair used only by `test/service-deadlines.test.js` to serve TLS on 127.0.0.1. They protect nothing and are not secrets; secret scanners may still flag the private key.

`user-aquarium.json` is a copy of the aquarium part of a user's own saved Lastra settings (the land habitats and the saved habitats left out). `test/aquarium-motion-audit.test.js` measures the motion of that tank on the panel, so the tests never read the settings of whoever runs them.
