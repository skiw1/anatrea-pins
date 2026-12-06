# Anatrea Pins

Place a pin on a 3D landmark or paint a named area on a model. Give each annotation accepted answers and choose which ones students can practise in a timed test.

**[Try the demo](https://skiw1.github.io/anatrea-pins/anatrea-pins-demo.html)** · Opens in your browser with sample models. No installation or sign-in required.

### Anatrea Pins in practice

[![Watch the editor, test and progress walkthrough](./walkthrough-preview.jpg)](https://skiw1.github.io/anatrea-pins/#walkthrough)

[Watch the 20-second walkthrough](https://skiw1.github.io/anatrea-pins/#walkthrough). Rotate a bearing, separate its parts, answer a timed question and reopen the saved results. The final clip shows the same kind of exercise in Anatrea’s anatomy atlas. The [earlier recording](https://raw.githubusercontent.com/skiw1/anatrea-pins/43c66823a26723012a1cbc5bef6cb092ed6681a2/anatrea-in-practice.mp4) remains available.

Models shown in the video: [Open3DModel](https://ana3d.app/en/atlas/o3d-lower-limb/) (Jan Kooloos, Eungyeol Lee et al.) and [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) (Gauthier Kervyn and contributors, based on BodyParts3D), under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Quick start with npm

Use Node.js 22.15 or newer. In the terminal, run this from the project that will use the library:

```sh
npm install anatrea-pins
```

The npm package declares Three.js `0.170.x` as a peer dependency. If your project already uses Three.js, make sure its version matches this range. The core project and quiz APIs are renderer-independent.

Save the following JavaScript as `quick-start.mjs` in that project. The example uses a simple Three.js box, so you don't need to download a 3D model.

```js
import { createProject } from 'anatrea-pins';
import { createThreeSurface } from 'anatrea-pins/three';
import { BoxGeometry, Mesh } from 'three';

const project = createProject('my-first-model');
const surface = createThreeSurface(new Mesh(new BoxGeometry()));

console.log(project.modelId, typeof surface.pick);
```

Back in the terminal, run `node quick-start.mjs`. It should print `my-first-model function`.

The npm package contains the library. For the editor and sample models, use the [online demo](https://skiw1.github.io/anatrea-pins/) or the [GitHub source checkout](https://github.com/skiw1/anatrea-pins).

## Use quiz statistics in your own viewer

The online demo and the GitHub source include practice history, painted areas, part detection and custom markers. The published npm release is **0.4.1**. To use the newer APIs from the repository today, install the source in your application:

```sh
npm install github:skiw1/anatrea-pins#main
```

The same `anatrea-pins` import then works with your own buttons, layout and storage. Pin this dependency to the commit you test for reproducible builds.

```js
import { createExam, createPracticeAttempt, summarizePractice } from 'anatrea-pins';

// project is your pin project. Create one ID and timestamp per test.
const exam = createExam(project);
const id = crypto.randomUUID();
const startedAt = Date.now();

function submitAnswer(questionId, text) {
  exam.submit(questionId, text);
  return finishedAttempt();
}

// Also call from the countdown when time expires.
function finishedAttempt() {
  const result = exam.results();
  if (!result) return null;
  return createPracticeAttempt(result, { id, modelId: project.modelId, startedAt });
}
```

Save the first completed attempt under its ID. Pass all of one learner’s saved attempts to `summarizePractice(attempts)`. The return value contains:

| Field | What you can show |
| --- | --- |
| `overall` | Completed tests, correct and total answers, weighted accuracy, timeouts and time spent in completed tests |
| `models` | The same totals per model |
| `history` | Dated scores, most recent first |
| `toReview` | Missed pins for each model, including timeouts |

Timestamps and durations use milliseconds. An empty history returns `accuracy: null`. A timeout counts as a missed question. Repeated attempt IDs count once. The summary uses model and pin IDs, so similarly named parts from different models stay separate.

In the demo, open **Test → Practice history**. History also appears below the answers after a test. It persists on this device in this browser, separately from annotation JSON. Typed answers are omitted from saved statistics. In a signed-in app, store each attempt against the current learner in your own database and render the returned data however you like. [Browser storage and rendering example](demo/practice-panel.js).

## Why download it?

Use the standalone editor to annotate a 3D model and turn those annotations into a timed identification test. The editor opens local GLB files in your browser and saves the annotations as a reusable JSON file.

- **Anatomy teaching:** Isolate a bone, pin its landmarks and set accepted Latin names. Share the model and pin file so students can practise 30-second identifications.
- **Technical training:** Open a GLB exported from a CAD tool, separate the parts of an assembly and annotate components. Use the same pins for a parts-identification exercise.
- **Existing viewers:** Keep your own 3D viewer. Use Anatrea Pins to author the data, then use its JavaScript API to resolve the pin positions and run a test.

## Try the demo from the source checkout

The demo and its example models are available in the source checkout. Open `anatrea-pins-demo.html` directly in a browser with WebGL. You can build this single-file version from the source with `npm run build:demo`.

To work on the demo as separate source files, use Node.js 22.15 or newer. From this directory run:

```sh
npm run demo
```

Open [127.0.0.1:4178](http://127.0.0.1:4178) in a browser with WebGL. The demo bundles Three.js and runs without package installation or a network connection. English is the default, and the language selector also offers Slovak.

1. **Model** — choose the femur, knee bones or flanged bearing sample, or open a self-contained, uncompressed GLB from your device.
2. **Parts** — check the pieces you want to move under **Detected parts** and leave the others unchecked. Choose an axis, move radially away from the centre or follow each part's main axis, then adjust **Exploded view**. **Reset** reassembles the model. The bearing starts with five groups. Enable **Show disconnected pieces separately** to work with the individual balls. Use **Part visibility** to isolate or hide mesh groups.
3. **Pins** — click or tap a part to highlight it and see its saved pin names. If the part has no pin, **Add pin position** starts a draft at the clicked point. You can also use **Add pin** and **Place on model** to set a position manually. The pin tip marks the surface contact. Save the pin with its name and optional accepted answers, one per line. Saved pins can be renamed, moved or deleted.
4. **Test** — set the number of pins and seconds per pin. Only enabled pins are drawn, without repeats. Each question starts with the assembled model. If another surface covers the pin, the view adjusts to reveal it. The test grades each answer and shows the accepted names at the end.
5. **Export** — choose **Download JSON** to save the pin positions and test settings. To reopen the file, select the same built-in sample or open the original GLB, then use **Import JSON** under **Pins**. The JSON stores annotations and test settings. The model supplies the geometry.

### Use your own pin model

Turn on **Pins → Pin appearance → Dynamic labels** to connect surface points to numbered names beside the viewer. Labels follow rotation, zoom and exploded parts. Covered points and names fade. A practical question shows its number and a question mark until the results. On a crowded screen the active pin has priority, followed by visible points.

For your own Three.js viewer, call `surface.projectAnchors(camera, anchors)` when the camera or model changes. Each entry is either `null` (hidden or outside the view) or `{ x, y, occluded }` in normalized device coordinates. Convert to screen pixels using the canvas dimensions. The demo places the numbered labels in a separate column.

Open **Pins → Pin appearance → Import pin model** and choose a self-contained static GLB. It replaces the marker for every pin in this editor session, including practical tests. **Default pin** restores the built-in shape. The annotation JSON stores surface anchors; share the GLB separately if others should see the same marker.

Orient the tip downwards and the head along +Y. The editor scales the model to the standard pin height and places the centre of its bottom face at the anchor. For an off-centre tip, add a node named `PinTip` at the contact point in your modelling tool.

In a custom Three.js viewer, import `createMarkerTemplate` from `anatrea-pins/three` and pass the loaded GLB scene and your desired height in scene units. Add `template.instantiate()` to a group positioned at `surface.resolve(anchor).point`, with its +Y axis aligned to the resolved normal. Instances share source geometries and materials. Remove the instances and call `template.dispose()` when replacing the template, then dispose the source assets when you no longer use them.

### Paint and practise a surface area

The area tools are available in the online editor and the GitHub source. For example, open **Flanged bearing**, then choose **Pins → Add area**.

1. Drag **Brush** over one mesh. Its radius is a percentage of model size. For the side of the bearing housing, try **Smooth surface** and click the wall. The angle sets how sharply two neighbouring triangles may meet before selection stops.
2. Keep the brush active as you turn the model. With a mouse, left-drag to paint, right-drag to rotate and scroll to zoom. On a touchscreen, paint with one finger, drag two fingers together to rotate and spread them to zoom. **Rotate model** also lets you switch to ordinary navigation. Refine the selection with **Eraser**. **Undo** and **Redo** work one stroke at a time.
3. Choose a **Highlight color**, enter a name and optional accepted answers, then save with **Include in practical tests** enabled. Click the painted surface and choose **Edit area** to recolor, rename, repaint or delete it. The colour is stored in the optional `area.color` field as `#RRGGBB`. Older areas use pink.
4. Start a test. An area question shows its pin and the painted surface in its saved colour. An ordinary pin question shows just its pin. Students can review the names and accepted answers after the test. Leaving the test restores the editor’s exploded view.

## Add it to an atlas

The core project and exam APIs are independent of the renderer. The included Three.js adapter works with static triangle meshes and was tested with Three.js 0.170.0. A different renderer can implement its own method of creating and resolving surface anchors. The reference demo shows a complete integration with vanilla JavaScript.

Install `anatrea-pins` in your atlas project, then create the surface adapter using the model's root object. Call `surface.pick` with the atlas camera and pointer coordinates converted to normalized device coordinates, with `x` and `y` from −1 to 1.

```js
import { createProject, serializeProject, upsertPin } from 'anatrea-pins';
import { createThreeSurface } from 'anatrea-pins/three';

const surface = createThreeSurface(modelRoot);
let project = createProject('femur-model-v1', {
  exam: { count: 1, secondsPerPin: 30 }
});

function annotate(camera, pointerNdc) {
  const anchor = surface.pick(camera, pointerNdc);
  if (!anchor) return;

  project = upsertPin(project, {
    id: 'femur-head',
    label: 'Caput femoris',
    answers: ['Femoral head'],
    inExam: true,
    anchor
  });

  const { point, normal } = surface.resolve(anchor);
  drawPinInYourAtlas(point, normal);
  return serializeProject(project);
}
```

The default mesh key is the child's path within the model hierarchy. You can supply your own stable keys via `createThreeSurface(root, { meshKey })`. A pin records its mesh, triangle index and position within that triangle. It follows mesh and parent transforms. The model ID should change when mesh topology or keys change. Rebind pins when switching to a different revision of a model.

Use `surface.structures()` to list the supported meshes with their keys, names and visibility. Pass an iterable of keys to `surface.setVisibleStructures(keys)` to display chosen meshes. Pass `null` to restore the original Three.js layers. This preserves mesh IDs and saved pin anchors. Hidden meshes are excluded from picking.

Call `surface.setExplodedView(0.5)` to separate the model's meshes visually. The amount ranges from 0 (original positions) to 1 (a gap between parts). By default, parts spread along the model's longest axis. For assemblies with a known direction, set `createThreeSurface(model, { explosionAxis: 'y' })`. Pass mesh keys as the optional second argument to move only those meshes away from the stationary assembly. Pin anchors remain on their original surface triangles, and `surface.resolve(anchor)` returns each pin's current world position.

Use `surface.detectedParts()` to list disconnected pieces within each mesh after welding coincident vertices for detection. To work with whole mesh groups, pass `{ split: false }` to both `detectedParts` and `setPartExplosion`. The following example moves just one detected piece along the model's positive Y axis:

```js
const [part] = surface.detectedParts();
surface.setPartExplosion(0.5, { keys: [part.key], direction: '+y' });
// When finished with the preview:
surface.setPartExplosion(0);
```

Other directions are `auto`, signed X/Y/Z axes, `radial` and `part-axis`. `surface.detectedPartKey(anchor)` maps a saved anchor to its piece. Preview picks keep the original mesh key and triangle index. Reset removes the temporary render objects and restores the original mesh. The exploded view lasts for the editor session.

### Surface area API and file compatibility

The GitHub source adapter provides `areaTools(meshKey)`. This example uses the `surface` and `project` from the integration example above. Call it with a successful `surface.pick(camera, pointerNdc)` and a brush radius in scene units.

```js
function saveArea(hit, radius) {
  const tools = surface.areaTools(hit.mesh);
  const ranges = tools.brush(hit, radius);
  project = upsertPin(project, {
    id: 'anterior-surface',
    label: 'Facies anterior',
    answers: ['Anterior surface'],
    inExam: true,
    anchor: tools.anchor(ranges, hit),
    area: { triangleRanges: ranges }
  });
}
```

For a smooth selection, use `tools.smooth(hit, angleInDegrees)`. To combine strokes on the same mesh, import `editAreaRanges` from `anatrea-pins` and call `editAreaRanges(current, stroke)` to paint or `editAreaRanges(current, stroke, { erase: true })` to erase. Recalculate the anchor after editing a nonempty selection. The adapter projects the area-weighted centre onto the nearest painted triangle, including when the centre falls in a gap.

In your own viewer, camera gestures and materials belong to your UI. To draw a painted answer during a quiz, use the ID from `exam.current()` to look up that pin in `project.pins`. For an area, call `surface.areaTools(pin.anchor.mesh).patches(pin.area.triangleRanges)`. Each patch provides vertex indices into its display object's position attribute and boundary masks for the outline. Draw it with `pin.area.color` or your default colour, and use `surface.resolve(pin.anchor)` for the marker. Refresh the patches after changing the exploded view. The offline demo implements this workflow in `demo/app.js` and `demo/area-overlay.js`.

Projects with ordinary pins still export as JSON version 1. Adding a surface area produces version 2. Each area pin uses its existing `anchor.mesh` and adds inclusive runs of original triangle indices. For example, `"area": { "triangleRanges": [[4, 6], [10, 10]] }` selects triangles 4, 5, 6 and 10. The new reader opens both versions. Use the new reader when sharing a version 2 file. A built-in sample and a manually opened copy of its GLB have different model IDs, so reopen each project through the same model choice used to create it.

Triangle adjacency is built on demand and cached per geometry in the surface adapter. Brush strokes reuse it, and rotating an unchanged view reuses the overlay. On dense meshes, the first preparation can take noticeably longer than subsequent brush selections. Recreate the adapter after changing mesh topology.

For storage, save the serialized project to a file, your own browser storage or your own API. On load, use `parseProject(json)` and compare the returned `modelId` with your loaded model ID before resolving the anchors. The demo uses a SHA-256 file digest as the model ID for imported GLBs.

Use `createExam(project)` for practice. `exam.current()` returns the current anchor and remaining time. Pass its ID and the typed answer to `exam.submit(id, answer)`. `exam.lastResponse()` returns the outcome of the most recently recorded answer or timeout. `exam.results()` returns the score and responses after completion. The demo shows feedback after each pin and compares submitted answers with accepted answers at the end. Answer matching ignores case and repeated whitespace. Provide accepted alternate spellings as explicit aliases. The demo keeps answers in the browser for self-study. An official graded exam would need server-side storage and grading.

## Development

```sh
npm test
```

The tests cover both JSON versions, brush selection on thin walls, edge-limited smooth selection, erasing, surface anchors, overlay boundaries, quiz timing and grading, pin visibility, part separation and editor gestures.

Run `npm run pack:library` from the source checkout to build a release archive. It includes the library, README and license. The demo and test commands are available from the source checkout.

The library code is under the MIT license. The demo bundles Three.js and its addons under their [MIT license](https://github.com/skiw1/anatrea-pins/blob/main/demo/vendor/three/LICENSE). The demo's Open3DModel bone meshes are under CC BY-SA 4.0. See [model attribution](https://github.com/skiw1/anatrea-pins/blob/main/demo/models/ATTRIBUTION.md) for credits.
