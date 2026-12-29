# TouchMeJoystick

Unified input handling for web games - supports touch controls, physical gamepads, keyboards, and multi-player.

You can create your Virtual Touch Joysticks and buttons on Canvas HTML, ThreeJS scenes, or you can customize it further for any other rendering library by simply extending AbstractRendering class

Here's a Demo using ThreeJS using 2 cameras, a Perspective camera to show the world (with Orbital Controls) and a Ortographic camera to show the Virtual Joystick. Orbital controls are disabled when using the Virtual Touch buttons/joystick for a better experience.

[**PLAY IT YOURSELF!**](https://quantumentangled.dev/touchme-joystick/joythreejs3Dper.html)

<img src="demo_with_orbital_control_support.png?raw=true" width="20%" alt="Demo of TouchMeJoystick">

You can view the source code of the Demo at [joythreejs3Dper.html](joythreejs3Dper.html)

You also have other Demos in [joyfloating.html](joyfloating.html) (floating joysticks to move and aim), [joydpad.html](joydpad.html) (D-pad to move on a grid, with controls you can fade and arrange), [joybeat.html](joybeat.html) (jump on each beat of the music, with a D-pad that has a double arrow), joycanvasmin.html (supports multiplayer), joythreejsmin.html (only using an Ortographic camera) and joythreejs3Dmin.html (if you are only interested in the pieces that creates a touch joystick)

<img src="demo_custom_layout.png?raw=true" width="20%" alt="Custom layout demo">

## Features

- 🎮 **Multi-device**: Touch, Physical gamepad, keyboard
- 👥 **Multi-player**: Up to 4 players with independent controls  
- 📱 **Touch-optimized**: Visual on-screen controls
- 🎯 **Unified API**: One interface for all input types
- 🔌 **Flexible rendering**: Canvas2D, Three.js, or custom

## Installation

```
npm install touchme-joystick
```

```javascript
import { InputManager, StandardMapping, Canvas2DRenderer } from 'touchme-joystick';
import { ThreeJSRenderer } from 'touchme-joystick/three'; // only if you use Three.js, 0.140 or newer
```

It includes TypeScript types.

Without npm, copy this folder into your project and import the files:

```javascript
import { InputManager, StandardMapping } from './touchme-joystick/src/input/core/InputManager.js';
import { Canvas2DRenderer } from './touchme-joystick/src/input/renderers/Canvas2DRenderer.js';
```

The examples below import the files. With npm, import the same names from `touchme-joystick`, or from `touchme-joystick/three` for the Three.js renderers.

## Quick Start

```javascript
// Setup
const inputManager = new InputManager();
const canvas = document.getElementById('gameCanvas');
const renderer = new Canvas2DRenderer(canvas);

// Create on-screen controls
const thumbRadius = 20; // default if not passed as param
const device = inputManager.createOnScreenDevice({ renderer: renderer, thumbRadius: thumbRadius });

const joystick = device.createJoystick({
  id: 'joystick',
  position: { x: 100, y: 300 },
  size: 60
});

const buttonA = device.createButton({
  id: 'buttonA',
  position: { x: 400, y: 300 },
  size: 30,
  buttonIndex: StandardMapping.buttons.A, //can be any index, but StandardMapping is encouraged for physical Gamepad support
  label: 'A'
});

// Game loop
function update() {
  inputManager.update();
  
  // Get input
  const stick = inputManager.getStick('LEFT');
  player.move(stick.x, -stick.y); // up is +1 on the stick, but y grows downwards on a canvas
  
  if (inputManager.isButtonPressed(StandardMapping.buttons.A)) {
    player.jump();
  }
  
  requestAnimationFrame(update);
}
update();
```

## Keyboard

```javascript
inputManager.createKeyboardDevice();
```

That's all for a single player: `getStick()` and `isButtonPressed()` read every device.

| Keys | Input |
|---|---|
| WASD, arrows | Left stick |
| Space | A |
| J, K, L | X, B, Y |
| Q, E | LB, RB |
| Enter | START |

Use `keys` to choose your own. It replaces the default keys, add `...DefaultKeys` to extend them:

```javascript
import { InputManager, DefaultKeys } from './touchme-joystick/src/input/core/InputManager.js';

inputManager.createKeyboardDevice({
  keys: {
    ...DefaultKeys,
    KeyF: 'RT',                     // any StandardMapping button name, or a button index
    ArrowUp: 'RIGHT_STICK_UP',      // LEFT_STICK_ or RIGHT_STICK_ and UP, DOWN, LEFT or RIGHT
    ArrowDown: 'RIGHT_STICK_DOWN'
  }
});
```

Keys are [`KeyboardEvent.code`](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code) values. They are positions on the keyboard, so WASD is in the same place on every layout. Text fields and browser shortcuts keep working.

Two players can share a keyboard with one device each:

```javascript
const keyboard1 = inputManager.createKeyboardDevice({ keys: { KeyA: 'LEFT_STICK_LEFT', KeyD: 'LEFT_STICK_RIGHT', Space: 'A' } });
const keyboard2 = inputManager.createKeyboardDevice({ keys: { ArrowLeft: 'LEFT_STICK_LEFT', ArrowRight: 'LEFT_STICK_RIGHT', Enter: 'A' } });
inputManager.assignDeviceToPlayer(keyboard1.id, 0);
inputManager.assignDeviceToPlayer(keyboard2.id, 1);
```

## Multi-Player

```javascript
// Player 1
const device1 = inputManager.createOnScreenDevice({ renderer: renderer1 });
inputManager.assignDeviceToPlayer(device1.id, 0);
const p1_joystick = device1.createJoystick({ id: 'p1_joystick', position: { x: 100, y: 300 }, size: 60 });

// Player 2 - Physical gamepad auto-assigns
inputManager.on('gamepadconnected', (e) => {
  console.log(`Gamepad connected to Player ${e.playerIndex + 1}`);
});

// Check player-specific input, on any of their devices
if (inputManager.isButtonPressedForPlayer(StandardMapping.buttons.A, 0)) player1.jump();
if (inputManager.isButtonPressedForPlayer(StandardMapping.buttons.A, 1)) player2.jump();
```

A player can have several devices and use any of them:

```javascript
inputManager.assignDeviceToPlayer(touchDevice.id, 0);
inputManager.assignDeviceToPlayer(keyboard.id, 0);

// Gamepads go to the next player without devices. To give them all to player 1 instead:
inputManager.on('gamepadconnected', (e) => {
  inputManager.unassignDevice(e.device.id);
  inputManager.assignDeviceToPlayer(e.device.id, 0);
});
```

> **Changed:** `assignDeviceToPlayer()` used to replace the device the player had, now it adds one more. To replace it, call `unassignPlayer(playerIndex)` first.

## API

### InputManager

Button state advances once per `inputManager.update()`. Call it once per frame, before reading input.

Sticks read right and up as `+1`, left and down as `-1`, on every device and renderer.

> **Changed:** touch joysticks on `Canvas2DRenderer` and `CompositeCanvasRenderer` used to read up as `-1`, the opposite of a gamepad. If your game was built around that, use `-stick.y` where it used `stick.y`.

```javascript
// Devices
createOnScreenDevice(options)         // Create touch controls
createKeyboardDevice(options)         // Use the keyboard, options: { keys }
assignDeviceToPlayer(deviceId, playerIndex)  // Give the player one more device
unassignDevice(deviceId)              // Take the device from its player, it stays connected
unassignPlayer(playerIndex)           // Take every device from the player
getPlayerDevices(playerIndex)         // Devices of the player
removeDevice(deviceId)                // Remove device, its controls and its player assignment
dispose()                             // Remove every device and listener, eg: when leaving the game screen

// Input queries (any device)
isButtonPressed(button)               // button: any index or 'A', 'B', 'X', 'Y', etc.
isButtonJustPressed(button)           // True on first frame pressed
isButtonJustReleased(button)          // True on first frame released
getStick(stick)                       // stick: 'LEFT' or 'RIGHT', returns {x, y}
getAxis(axis)                         // axis: 0-3 or 'LEFT_STICK_X', etc.

// Player-specific
isButtonPressedForPlayer(button, playerIndex)
getStickForPlayer(stick, playerIndex)

// Events
on('buttondown', callback)            // {button, device, playerIndex}
on('buttonup', callback)              // {button, duration, device, playerIndex}
on('buttonpress', callback)           // Released before 500ms, {button, duration, device, playerIndex}
on('buttonlongpress', callback)       // Held for 500ms, {button, duration, device, playerIndex}
on('axischange', callback)            // When a stick value changes, {axis, value, device, playerIndex}
on('gamepadconnected', callback)      // {device, gamepad, playerIndex}
```

### OnScreenDevice

```javascript
createButton(options)                 // Create visual button
createJoystick(options)               // Create visual joystick
createDPad(options)                   // Create visual D-pad
```

### Control Options

```javascript
{
  position: { x, y },                // World position
  size: 60,                          // Size in world units
  id: 'unique-id',                   // Required unique ID
  buttonIndex: 0,                    // Usage of StandardMapping values is encouraged for Physical Gamepad support
  label: 'A',                        // Button label. By default its short name (A, LB...), '' for none
  labelColor: 0xffffff,              // Color of the label (hex or string)
  color: 0xff0000,                   // Color (hex or string)
  activeColor: 0xff5959,             // Only buttons and D-pads: color while pressed, a lighter shade of color by default
  knobColor: 0xffffff,               // Only joysticks: color of the knob, same as color by default
  opacity: 0.7,                      // From 0 (invisible) to 1 (solid)
  visible: true,                     // false to hide it, players can't press it then
}
```

`position`, `size`, `opacity` and `visible` can change at any time, eg: to let players choose how much they see of the controls:

```javascript
for (const control of device.controls.values()) {
  control.opacity = 0.4;
}
```

> **Changed:** joysticks used to ignore `color` and were always grey. Without a `color` they still are.

## Standard Mapping

```javascript
StandardMapping.buttons = {
  A: 0, B: 1, X: 2, Y: 3,
  LB: 4, RB: 5, LT: 6, RT: 7,
  SELECT: 8, START: 9,
  LS: 10, RS: 11,
  DPAD_UP: 12, DPAD_DOWN: 13,
  DPAD_LEFT: 14, DPAD_RIGHT: 15,
  HOME: 16
};

StandardMapping.axes = {
  LEFT_STICK_X: 0, LEFT_STICK_Y: 1,
  RIGHT_STICK_X: 2, RIGHT_STICK_Y: 3
};
```

## Renderers

```javascript
// Canvas2D
import { Canvas2DRenderer } from './touchme-joystick/src/input/renderers/Canvas2DRenderer.js';
const renderer = new Canvas2DRenderer(canvas);

// Canvas2D with several canvases, eg: one per player. Canvases can be added at any time
import { CompositeCanvasRenderer } from './touchme-joystick/src/input/renderers/CompositeCanvasRenderer.js';
const renderer = new CompositeCanvasRenderer();
renderer.addCanvas('player1', canvas1);
renderer.setActiveCanvas('player1'); // new controls go to this canvas

// Three.js
import { ThreeJSRenderer } from './touchme-joystick/src/input/renderers/ThreeJSRenderer.js';
const renderer = new ThreeJSRenderer(scene, camera, webglRenderer);

// Three.js with solid 3D buttons (the scene needs lights)
import { ThreeJSRenderer3D } from './touchme-joystick/src/input/renderers/ThreeJSRenderer3D.js';
const renderer = new ThreeJSRenderer3D(scene, camera, webglRenderer);
```

> **Changed:** the Three.js renderers used to ignore `label`, now they draw it. If you put your own text or icons on the buttons, use `label: ''`. Buttons without a `label` used to say A on a canvas, whatever their `buttonIndex`.

The Three.js renderers place controls on the Z=0 plane and work with orthographic and perspective cameras.

If you extend `AbstractRenderer` and y grows downwards in your world (like in a canvas), set `this.yDown = true` in the constructor.

## D-Pad

```javascript
const dpad = device.createDPad({
  id: 'dpad',
  position: { x: 100, y: 300 },
  size: 60,
  diagonals: true,  // Optional: false to press one direction at a time, eg: in menus and grids
  deadzone: 0.2     // Optional: center that presses nothing, relative to the size
});

if (inputManager.isButtonJustPressed('DPAD_UP')) menu.previous();
```

It presses the `DPAD_UP`, `DPAD_DOWN`, `DPAD_LEFT` and `DPAD_RIGHT` buttons, the same as the D-pad of a gamepad. One thumb is enough, it can slide from one direction to another.

### Other Arrows

A D-pad can have other arrows, and they can press any button. This one is for a game that jumps left, right, up or twice as high on each beat of its music. It has a second arrow above the one to go up, and none to go down:

```javascript
const DOUBLE_UP = 17; // gamepads use the buttons from 0 to 16

device.createDPad({
  id: 'dpad',
  position: { x: 100, y: 300 },
  size: 60,
  buttons: {
    left: 'DPAD_LEFT',
    right: 'DPAD_RIGHT',
    up: 'DPAD_UP',
    doubleUp: DOUBLE_UP
  },
  sizes: { doubleUp: 1.3 },  // Optional: make some arrows bigger or smaller than the others, 1 by default
  diagonals: false,  // one arrow at a time
  multiTouch: true   // Optional: every finger presses its own arrow, to tap fast with both thumbs. false by default
});

inputManager.on('buttondown', ({ button }) => {
  if (button === DOUBLE_UP) nextJump = 'double up';
});
```

`sizes` can change at any time too: `dpad.sizes = { left: 1.2, right: 1.2 }`.

There are also `doubleDown`, `doubleLeft` and `doubleRight`. Gamepads don't have a button for them, so use one of the others there. Keyboards can have a key for it: `keys: { Space: 17 }`.

You can see it in [joybeat.html](joybeat.html).

If you extend `AbstractRenderer`, draw the `dpad-arm` visuals: one for each `direction`, all with the `position` and `size` of the D-pad. `sizes` has the relative size of all of them.

## Advanced

### Floating Joystick
```javascript
// Comes to the thumb instead of making the player look for it
const joystick = device.createJoystick({
  id: 'joystick',
  position: { x: 100, y: 300 },  // where it rests when nobody touches it
  size: 60,
  floating: true,
  // Optional: where it reacts to touches, in fractions of the canvas. By default the left half
  // for the left stick and the right half for the right stick
  area: { left: 0, right: 0.5, top: 0.3, bottom: 1 },
  hideUntilTouched: true, // Optional: only show it while a thumb holds it, false by default
  followThumb: true       // Optional: see below, false by default
});
```
Buttons inside the area go first, so they still work.

With `followThumb`, a thumb that slides past the joystick drags it along. Players can turn around right away, without going back to where they started. It works for joysticks that aren't floating too, they go back to their place when the thumb lifts.

### Slices and Taps
A joystick can also press buttons: one for a quick slice to each side, and another one for a tap. For games that move one step at a time:
```javascript
const joystick = device.createJoystick({
  id: 'joystick',
  position: { x: 100, y: 300 },
  size: 60,
  floating: true,     // Optional, like followThumb. Slices start where the thumb lands
  followThumb: true,
  buttons: {          // Optional: leave out the ones you don't need
    up: 'DPAD_UP',
    down: 'DPAD_DOWN',
    left: 'DPAD_LEFT',
    right: 'DPAD_RIGHT',
    tap: 'A',
    doubleTap: 'B'
  },
  sliceDistance: 16,  // Optional: how far a thumb goes before it's a slice, less than that is a tap
  doubleTapTime: 300  // Optional: how long after a tap another one can land to be a double tap, in milliseconds
});

if (inputManager.isButtonJustPressed('DPAD_UP')) player.stepUp();
```

`sliceDistance` is in pixels of the page, for every renderer. It stays the same if the joystick gets bigger or smaller, and it can change at any time.

Each touch is one slice or one tap. A slice is pressed as soon as the thumb goes far enough, until it lifts. A tap is pressed when the thumb lifts, before that it could still become a slice.

A double tap presses `tap` and then `doubleTap`. The first tap doesn't wait to see if there is another one, or every tap would be late. Without a button for `doubleTap` they are just two taps. If players tap fast in your game, eg: on each beat of the music, use a lower `doubleTapTime`.

Buttons wait for the next `inputManager.update()`. Games that need the exact moment, like the ones that follow music, can listen to the joystick:
```javascript
// When the thumb got to sliceDistance, worked out between two touch events
joystick.on('slice', ({ direction, time }) => hop(direction, time));

// It was a tap if there is no direction. Canceled: the player didn't lift it, eg: a phone call came in
// doubleTap: it's the second tap of a double one
joystick.on('lift', ({ direction, canceled, doubleTap, time }) => {
  if (!direction && !canceled) start(time);
});
```
Times are in milliseconds, like `performance.now()`. These events don't need `buttons`.

A joystick belongs to one thumb. To slice with both, create two with the same `area`: the second thumb gets the one that is free.

### Sharp Controls on Phones
A canvas looks blurry on high-resolution screens unless it has more pixels than its size on the page. `setSize()` takes care of that:
```javascript
const resize = () => {
  renderer.setSize(window.innerWidth, window.innerHeight); // instead of canvas.width and canvas.height
  joystick.position = { x: 90, y: window.innerHeight - 90 };
};
resize();
window.addEventListener('resize', resize);
```
Positions, sizes and `thumbRadius` are then in page pixels, the same on every screen. Use the width and height you passed to place controls, `canvas.width` is bigger.

An optional third parameter sets the pixel ratio, `window.devicePixelRatio` by default. With `CompositeCanvasRenderer` the canvas id goes first: `renderer.setSize('player1', width, height)`.

For Three.js, use `setPixelRatio()` of your `WebGLRenderer`.

### Sliding Over Buttons
A finger presses the buttons it slides over, unless it's holding a joystick or a D-pad. To let that thumb press them too:
```javascript
const device = inputManager.createOnScreenDevice({
  renderer: renderer,
  stickPressesButtons: true  // false by default
});
```

> **Changed:** a thumb holding a joystick used to press buttons. If your game was built around that, use `stickPressesButtons: true`.

### Arranging Controls
Hands and phones have different sizes, and some players are left-handed. To let them put the controls where they want:
```javascript
// Use what the player chose last time
device.setLayout(JSON.parse(localStorage.getItem('controls')));

// Save it every time they change something
device.on('layoutchange', ({ layout }) => {
  localStorage.setItem('controls', JSON.stringify(layout));
});

device.editing = true;   // eg: from the settings of your game
device.editing = false;  // when the player is done
device.setLayout(null);  // to put everything back
```

While `editing` is true players drag the controls instead of pressing them, and a second finger anywhere on the canvas makes the one they hold smaller or bigger. Hidden controls are shown too.

The layout has the distance of each control to the closest edges of the canvas, so it still works after the screen rotates. Your game can keep setting `position` and `size`: the player's position wins, and their size is relative to yours.

### Hiding Controls
Players with a gamepad or a keyboard don't need the touch controls. To hide them while they use those:
```javascript
const device = inputManager.createOnScreenDevice({
  renderer: renderer,
  autoHide: true  // false by default
});
```

They come back when the player touches the screen, or when the gamepad disconnects. That first touch only brings them back, it doesn't press anything. If you assign the touch controls to a player, only the other devices of that player hide them.

You can also hide them yourself, all of them or one at a time:
```javascript
device.visible = false;     // eg: while a menu is open
openButton.visible = true;  // eg: when the player gets near a door
```

Hidden controls can't be pressed, and anything held is released when it hides.

### Vibrate On Press
Touch buttons can't be felt, a short vibration tells players that they pressed one:
```javascript
const device = inputManager.createOnScreenDevice({
  renderer: renderer,
  vibrateOnPress: true  // false by default. Or a number of milliseconds, 15 by default
});

device.vibrateOnPress = false; // It can change at any time, eg: from the settings of your game
```

It works for buttons, D-pads, and the slices and taps of a joystick. Browsers that can't vibrate ignore it, like the ones on iPhones, and the others start after the first tap on the page.

### Deadzone
Sticks ignore movements smaller than the deadzone, `0.1` by default. From there they grow smoothly from 0, in the exact direction of the thumb.
```javascript
const joystick = device.createJoystick({ id: 'joystick', position: { x: 100, y: 300 }, size: 60, deadzone: 0.05 });

// Worn gamepads may need a bigger one
const inputManager = new InputManager({ gamepad: { deadzone: 0.2 } });
```

> **Changed:** each axis used to have its own deadzone, so sticks jumped from 0 to `0.1` and almost straight directions became exactly straight. Values at full tilt are the same, smaller ones are now a bit lower. If your game needs exactly straight directions (eg: in a menu), compare `stick.x` and `stick.y` and use the biggest.

### Gamepad Options
```javascript
const inputManager = new InputManager({
  gamepad: {
    deadzone: 0.2,            // 0.1 by default
    invertYAxis: false,       // Sticks read up as -1, like the browser reports them. true by default
    vibrateOnConnect: false,  // true by default
    logConnections: false     // Don't write to the console when they connect, true by default
  }
});
```
To change one of them later, eg: in a settings menu, use `deadzone` and `invertYAxis` of the devices in `inputManager.getGamepads()`.

### Joystick Gate Shape
```javascript
// Configure joystick response curve
const device = inputManager.createOnScreenDevice({ 
  renderer: renderer,
  stickGateFactor: 1.1  // 1.0 = circle, 1.414 = square, 1.1 = rounded square (PS4 analog alike)
});
```

## License

MIT