# Smart Home

The kiosk runs on the Raspberry Pi. The server runs from this checkout.
The live map uses [presence.js](../public/wizard/presence.js) and the
[live renderer](../public/wizard/opts/live/). The T3 project's Live map
folder is a link to that renderer.

## T3 conversations

- [Smart mirror redraw issue](t3-thread://v2/c3a2aea7-55ea-4dbc-94b9-eec275c02048/5558fb47-e512-44b1-be0a-b47fb773d7b1)
- [Smart mirror supplement schedule](t3-thread://v2/c3a2aea7-55ea-4dbc-94b9-eec275c02048/mcp:081f8cf3-084c-4c2e-978d-9f3765e0bd80)
- [Mirror interface redesign](t3-thread://v2/c3a2aea7-55ea-4dbc-94b9-eec275c02048/fcc7ba1d-83e0-4621-9c22-89bc21ae2fb2)
- [Smart mirror network and power](t3-thread://v2/c3a2aea7-55ea-4dbc-94b9-eec275c02048/110d5d11-795e-4838-83f3-b2fda04af06f)
- [Mirror UX and Sleep Awareness](t3-thread://v2/c3a2aea7-55ea-4dbc-94b9-eec275c02048/d7cfa9da-e7c3-4ac4-9f35-d2349d3368e9)

## How the room connects

The Smart Home project also covers the Echo Dot, Home Assistant and Eight Sleep.
The room's voice bridge handles alarms and lighting. The mirror reads the
resulting light states and can signal a fresh walk-by to Home Assistant.

The morning map shows provisional sleep duration separately from the final
score. Only a completed session can supply the recorded wake time. The evening
reminder follows the alarm or planned wake time, superseding the original
meeting-based schedule. See [reminder.js](../src/reminder.js) for its guards.

The full conversation index and bedroom controls live in the project's
private Smart Home guide folder.
