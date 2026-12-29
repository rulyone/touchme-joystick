// Entry point of the npm package. The Three.js renderers are in three.js, so games without it can use this one
export { InputManager, StandardMapping, DefaultKeys } from './input/core/InputManager.js';
export { InputDevice } from './input/devices/InputDevice.js';
export { OnScreenDevice } from './input/devices/OnScreenDevice.js';
export { KeyboardDevice } from './input/devices/KeyboardDevice.js';
export { GamepadDevice } from './input/devices/GamepadDevice.js';
export { AbstractRenderer } from './input/renderers/AbstractRenderer.js';
export { Canvas2DRenderer } from './input/renderers/Canvas2DRenderer.js';
export { CompositeCanvasRenderer } from './input/renderers/CompositeCanvasRenderer.js';
