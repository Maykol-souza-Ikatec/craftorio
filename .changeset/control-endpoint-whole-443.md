---
"@craftorio/engine": patch
---

The control channel writes control/endpoint.json whole or not at all (#443): a client that read it the moment it appeared could find it empty and fail with "Unexpected end of JSON input".
