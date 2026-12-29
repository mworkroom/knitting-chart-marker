# Knitting Chart Marker

A browser-based PDF viewer for following knitting charts with a keyboard, Bluetooth remote or touch.

PDFs stay on the device. The app saves settings and the last displayed row in this browser, including a working chart for each page and rotation. The PDF and preview images are never stored by the app.

## Resume a project

- Choose the PDF again, or select its entry in **My Projects** and pick the file. A content fingerprint identifies the PDF even after a rename.
- Open the folder in the toolbar to switch projects. Use **•••** to rename a project, start a separate one from the same PDF, or remove a closed project. Removing a project leaves the PDF untouched.
- For an updated edition, select the original project first. When page sizes and counts match, the app offers to copy settings and progress to a new project. Check the grid before knitting.
- Use the same browser and device. Clearing site data, private browsing or browser storage eviction can remove local saves. Cross-device sync and offline loading are planned.

## Follow a chart

1. Open a PDF and select a page. Tap the page number to jump. For a sideways chart, use **Fit → Rotate left 90°** first.
2. Choose **Set Chart**. Drag across the outside of the printed grid, or tap two opposite corners. Exclude the row numbers and surrounding text.
3. Enter the number of visible rows in **Rows**. Check the first, middle and last bands against the grid. Drag the handles or select an edge and use the arrows to fine-tune it.
4. Enable **Repeat** to loop the whole chart. Use **Row settings** for different starting numbers, reading directions or a smaller repeat range. Choose **Apply**.
5. Use **←** to move down and **→** to move up. Tap the current row to jump. **Adjust Chart** keeps the current row when possible.

## While knitting

- Pinch on the PDF to zoom, drag to pan and use **Fit Chart** to see the entire selection again.
- Use **View** to move the chart under the highlight, change color, opacity or thickness, add up to two draggable vertical markers, or assign remote keys. Thickness does not change the row spacing.
- The lock prevents accidental panning, zooming and editing. Row controls still work. The bulb requests screen wake lock on supported devices.
- The target brings the current row into view. **Focus mode** hides the controls. Tap the chart to bring them back.
- For an uncalibrated page, drag the band and tap **Manual** to set its height or fine-tune its position. Switch back to manual mode after calibration via **View → Row guide**.

## Development

Serve this directory from HTTPS or localhost for Web Crypto. For example, run `python -m http.server 8000` and open [localhost](http://localhost:8000/). No build step is required. PDF.js and its worker load from cdnjs when opening a PDF. Run `node --test` for chart calculations and local saves. Append `#debug-keys` to the app URL to see the key events received from a remote.

See the [roadmap](docs/roadmap.md) for planned persistence, sync and multi-chart support.
