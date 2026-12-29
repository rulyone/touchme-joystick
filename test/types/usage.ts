// Never runs, `npm run test:types` checks that it compiles. Same examples as the README
import {
    InputManager, StandardMapping, DefaultKeys, InputDevice, GamepadDevice,
    AbstractRenderer, Canvas2DRenderer, CompositeCanvasRenderer, type WorldPosition
} from 'touchme-joystick';
import { ThreeJSRenderer, ThreeJSRenderer3D, ThreeJSRenderer3DPerspective } from 'touchme-joystick/three';
import * as THREE from 'three';

declare const canvas: HTMLCanvasElement;

const inputManager = new InputManager();
const renderer = new Canvas2DRenderer(canvas);
renderer.setSize(window.innerWidth, window.innerHeight);
const device = inputManager.createOnScreenDevice({ renderer, thumbRadius: 20, stickGateFactor: 1.1, stickPressesButtons: true, vibrateOnPress: true, autoHide: true });
device.vibrateOnPress = 30;

const joystick = device.createJoystick({
    id: 'joystick', position: { x: 100, y: 300 }, size: 60, color: 0xffffff, knobColor: '#ff8800', opacity: 0.5,
    deadzone: 0.05, floating: true, area: { top: 0.3 }, hideUntilTouched: true, followThumb: true,
    axisX: StandardMapping.axes.RIGHT_STICK_X, axisY: StandardMapping.axes.RIGHT_STICK_Y
});
joystick.position = { x: 90, y: window.innerHeight - 90 };
const slicer = device.createJoystick({
    id: 'slicer', position: { x: 100, y: 300 }, floating: true, followThumb: true, sliceDistance: 20,
    buttons: { up: 'DPAD_UP', down: 'DPAD_DOWN', left: 'DPAD_LEFT', right: 'DPAD_RIGHT', tap: 17, doubleTap: 'B' },
    doubleTapTime: 250
});
slicer.sliceDistance = 16;
slicer.doubleTapTime = 300;
const tapButton: number | undefined = slicer.buttons.tap;
slicer
    .on('slice', ({ direction, time }) => { const text: string = direction + time.toFixed(); })
    .on('lift', ({ direction, canceled, doubleTap, time }) => { const isTap: boolean = direction === null && !canceled && !doubleTap; })
    .on('change', ({ x, y, time }) => { const sum: number = x + y + time; });
const button = device.createButton({
    id: 'a', position: { x: 400, y: 300 }, size: 30, buttonIndex: StandardMapping.buttons.A,
    label: 'A', labelColor: '#000000', color: 0xff0000, activeColor: 0xff5959
});
button.color = '#00ff00';
const dpad = device.createDPad({ id: 'dpad', position: { x: 100, y: 100 }, size: 60, activeColor: 0xffffff, diagonals: false, deadzone: 0.3 });
dpad.diagonals = true;
const jumps = device.createDPad({ id: 'jumps', position: { x: 0, y: 0 }, buttons: { left: 'DPAD_LEFT', right: 'DPAD_RIGHT', up: 'A', doubleUp: 17 }, sizes: { doubleUp: 1.4 }, multiTouch: true });
jumps.sizes = { ...jumps.sizes, up: 1.2 };
const jumpButton: number | undefined = jumps.buttons.doubleUp;
for (const control of device.controls.values()) control.opacity = 0.5;
dpad.visible = !device.visible;
device.on('layoutchange', ({ layout }) => localStorage.setItem('controls', JSON.stringify(layout)));
device.setLayout(JSON.parse(localStorage.getItem('controls') ?? 'null'));
device.setLayout({ dpad: { left: 100, bottom: 80, scale: 1.2 } });
device.editing = !device.editing;
const distance: number | undefined = device.getLayout().dpad.left;
device.visible = true;
device.createButton({ id: 'open', position: { x: 0, y: 0 }, visible: false });

const stick: { x: number; y: number } = inputManager.getStick('LEFT');
const pressed: boolean = inputManager.isButtonPressed(StandardMapping.buttons.A) || inputManager.isButtonPressed('START');
const extra: boolean = inputManager.isButtonJustPressed(17);
const axis: number = inputManager.getAxis('LEFT_STICK_X') + inputManager.getAxisForPlayer(0, 0);

const keyboard = inputManager.createKeyboardDevice({ keys: { ...DefaultKeys, KeyF: 'RT', ArrowUp: 'RIGHT_STICK_UP', KeyG: 20 } });
inputManager.createKeyboardDevice();
inputManager.assignDeviceToPlayer(device.id, 0);
inputManager.assignDeviceToPlayer(keyboard.id, 0);
const devices: InputDevice[] = inputManager.getPlayerDevices(0);
const isPressed: boolean | undefined = inputManager.getPlayerInput(1)?.isButtonPressed('A');

inputManager
    .on('gamepadconnected', ({ device, gamepad, playerIndex }) => {
        device.deadzone = 0.2;
        device.vibrate(200, 0.5, 1);
        const id: string = gamepad.id;
        const player: number | null = playerIndex;
        inputManager.unassignDevice(device.id);
    })
    .on('buttonup', (event) => { const duration: number = event.duration; })
    .on('axischange', ({ axis, value }) => { const sum: number = axis + value; });

new InputManager({ gamepad: { deadzone: 0.2, invertYAxis: false, vibrateOnConnect: false, logConnections: false } }).dispose();

const composite = new CompositeCanvasRenderer();
composite.addCanvas('player1', canvas);
composite.setActiveCanvas('player1');
composite.setSize('player1', 300, 200, Math.min(window.devicePixelRatio, 2));

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera();
const webglRenderer = new THREE.WebGLRenderer();
for (const Renderer of [ThreeJSRenderer, ThreeJSRenderer3D, ThreeJSRenderer3DPerspective]) {
    inputManager.createOnScreenDevice({ renderer: new Renderer(scene, camera, webglRenderer) });
}

class CustomRenderer extends AbstractRenderer {
    override yDown = true;
    override screenToWorld(x: number, y: number): WorldPosition { return { x, y }; }
    override getCanvas() { return canvas; }
}
inputManager.createOnScreenDevice({ renderer: new CustomRenderer() });
inputManager.addDevice(new InputDevice('mine')).connected;
inputManager.getDevices().filter((device) => device instanceof GamepadDevice).forEach((pad) => pad.invertYAxis);
for (const control of device.controls.values()) {
    if (control.type === 'joystick') control.currentValue.x; else if (control.type === 'button') control.buttonIndex; else control.diagonals;
}

// Mistakes that have to be caught
// @ts-expect-error there is no such button
inputManager.isButtonPressed('Z');
// @ts-expect-error there is no such event
inputManager.on('buttonpressed', () => {});
// @ts-expect-error buttondown has no duration
inputManager.on('buttondown', ({ duration }) => {});
// @ts-expect-error the renderer is required
inputManager.createOnScreenDevice({});
// @ts-expect-error the id is required
device.createButton({ position: { x: 0, y: 0 } });
// @ts-expect-error only joysticks can float
device.createButton({ id: 'b', position: { x: 0, y: 0 }, floating: true });
// @ts-expect-error a D-pad has its own buttons
device.createDPad({ id: 'd', position: { x: 0, y: 0 }, buttonIndex: 12 });
// @ts-expect-error D-pads have no such arrow
device.createDPad({ id: 'd', position: { x: 0, y: 0 }, buttons: { jump: 17 } });
// @ts-expect-error joysticks have no such action
device.createJoystick({ id: 's', position: { x: 0, y: 0 }, buttons: { doubleUp: 17 } });
// @ts-expect-error there is no such stick direction
inputManager.createKeyboardDevice({ keys: { KeyF: 'LEFT_STICK_FORWARD' } });
