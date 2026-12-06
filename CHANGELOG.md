# Changelog

## Unreleased

- Add portable completed-test records and progress summaries. The editor saves practice history per browser and displays scores, accuracy by model, elapsed time, timeouts and missed pins.

- Enable numbered dynamic labels that follow the surface as the model moves and fade behind geometry. Practical questions display a question mark in place of the answer.

- Import a static GLB as the session’s pin appearance, with an optional named tip for precise contact. Custom Three.js viewers can use the same marker template.

- Paint named areas with a brush, a smooth-surface selection or an eraser. Undo and redo strokes, edit accepted answers and include selected areas in timed tests.
- Pick a highlight colour for each area. While painting, rotate with a right-drag or a two-finger drag and zoom with the wheel or a pinch. Area questions show the painted surface and its pin. Names and accepted answers appear in the results.
- Read project JSON versions 1 and 2. Point-only projects retain version 1. Version 2 stores areas as compact triangle ranges on the original mesh.
- Detect disconnected pieces within a mesh and preview their separation along a chosen direction. Pins and painted surfaces follow their pieces and return on reset.
- Correct pin orientation under mirrored or non-uniform scaling and inconsistent triangle winding on closed surfaces.
- Select parts by mouse or touch in the responsive English and Slovak editor. The offline demo groups controls under Model, Parts, Pins, Test and Export.
