// ---------- Buttons, sticks and keys ----------

export const StandardMapping: {
    readonly buttons: {
        readonly A: 0; readonly B: 1; readonly X: 2; readonly Y: 3;
        readonly LB: 4; readonly RB: 5; readonly LT: 6; readonly RT: 7;
        readonly SELECT: 8; readonly START: 9;
        readonly LS: 10; readonly RS: 11;
        readonly DPAD_UP: 12; readonly DPAD_DOWN: 13;
        readonly DPAD_LEFT: 14; readonly DPAD_RIGHT: 15;
        readonly HOME: 16;
    };
    readonly axes: {
        readonly LEFT_STICK_X: 0; readonly LEFT_STICK_Y: 1;
        readonly RIGHT_STICK_X: 2; readonly RIGHT_STICK_Y: 3;
    };
};

export type ButtonName = keyof typeof StandardMapping.buttons;
export type AxisName = keyof typeof StandardMapping.axes;
export type StickName = 'LEFT' | 'RIGHT';
export type StickDirection = `${StickName}_STICK_${'UP' | 'DOWN' | 'LEFT' | 'RIGHT'}`;

/** Right and up are positive. */
export interface StickValue {
    x: number;
    y: number;
}

/** What each key does. Keys are KeyboardEvent.code values, eg: KeyW or Space. */
export type KeyMap = Record<string, ButtonName | StickDirection | number>;

export const DefaultKeys: Readonly<KeyMap>;

// ---------- Events ----------

export interface EventEmitter<Events> {
    on<K extends keyof Events>(event: K, callback: (data: Events[K]) => void): this;
    once<K extends keyof Events>(event: K, callback: (data: Events[K]) => void): this;
    /** Without a callback it removes every listener of the event. */
    off<K extends keyof Events>(event: K, callback?: (data: Events[K]) => void): this;
    emit<K extends keyof Events>(event: K, data: Events[K]): boolean;
    removeAllListeners(event?: keyof Events): this;
    listenerCount(event: keyof Events): number;
    eventNames(): string[];
    setMaxListeners(n: number): this;
}

export interface DeviceButtonEvent {
    /** Index of the button. */
    button: number;
    device: InputDevice;
    timestamp: number;
}

export interface DeviceButtonReleaseEvent extends DeviceButtonEvent {
    /** How long it was pressed, in milliseconds. */
    duration: number;
}

export interface DeviceAxisEvent {
    /** Index of the axis. */
    axis: number;
    value: number;
    device: InputDevice;
    timestamp: number;
}

export interface DeviceEvents {
    buttondown: DeviceButtonEvent;
    buttonup: DeviceButtonReleaseEvent;
    /** Released before 500ms. */
    buttonpress: DeviceButtonReleaseEvent;
    /** Held for 500ms. */
    buttonlongpress: DeviceButtonReleaseEvent;
    axischange: DeviceAxisEvent;
    connected: { device: InputDevice };
    disconnected: { device: InputDevice };
    /** Only of on-screen devices: the player moved or resized a control. */
    layoutchange: { device: OnScreenDevice; layout: ControlLayout };
}

/** First player that has the device, or null. */
export interface WithPlayer {
    playerIndex: number | null;
}

export type ButtonEvent = DeviceButtonEvent & WithPlayer;
export type ButtonReleaseEvent = DeviceButtonReleaseEvent & WithPlayer;
export type AxisEvent = DeviceAxisEvent & WithPlayer;
export type GamepadEvent = { device: GamepadDevice; gamepad: Gamepad } & WithPlayer;

export interface PlayerDeviceEvent {
    device: InputDevice;
    playerIndex: number;
}

export interface InputEvents {
    buttondown: ButtonEvent;
    buttonup: ButtonReleaseEvent;
    /** Released before 500ms. */
    buttonpress: ButtonReleaseEvent;
    /** Held for 500ms. */
    buttonlongpress: ButtonReleaseEvent;
    axischange: AxisEvent;
    gamepadconnected: GamepadEvent;
    gamepaddisconnected: GamepadEvent;
    playerdeviceassigned: PlayerDeviceEvent;
    playerdeviceunassigned: PlayerDeviceEvent;
}

// ---------- Input manager ----------

/** Input of one player, from any of their devices. */
export interface PlayerInput {
    isButtonPressed(button: ButtonName | number): boolean;
    isButtonJustPressed(button: ButtonName | number): boolean;
    isButtonJustReleased(button: ButtonName | number): boolean;
    getButtonPressDuration(button: ButtonName | number): number;
    getAxis(axis: AxisName | number): number;
    getStick(stick?: StickName): StickValue;
    /** The last one assigned. */
    device: InputDevice;
    devices: InputDevice[];
}

export interface InputManagerOptions {
    /** For every gamepad that connects. */
    gamepad?: GamepadDeviceOptions & {
        /** True by default. */
        vibrateOnConnect?: boolean;
        /** Write to the console when gamepads connect and disconnect, true by default. */
        logConnections?: boolean;
    };
}

export interface InputManager extends EventEmitter<InputEvents> {}
export class InputManager {
    constructor(options?: InputManagerOptions);

    readonly supportsGamepad: boolean;

    /** Call it once per frame, before reading input. */
    update(): void;
    /** Remove every device and listener. The manager can't be used afterwards. */
    dispose(): void;

    // Devices
    createOnScreenDevice(options: OnScreenDeviceOptions): OnScreenDevice;
    createKeyboardDevice(options?: KeyboardDeviceOptions): KeyboardDevice;
    addDevice<T extends InputDevice>(device: T): T;
    removeDevice(deviceId: string): void;
    getDevices(): InputDevice[];
    getGamepads(): GamepadDevice[];
    getKeyboards(): KeyboardDevice[];
    getOnScreenDevices(): OnScreenDevice[];

    // Players
    /** Give the player one more device. */
    assignDeviceToPlayer(deviceId: string, playerIndex: number): void;
    /** Take the device from its player, it stays connected. */
    unassignDevice(deviceId: string): void;
    /** Take every device from the player. */
    unassignPlayer(playerIndex: number): void;
    hasPlayerDevice(playerIndex: number): boolean;
    /** The last device assigned to the player. */
    getPlayerDevice(playerIndex: number): InputDevice | undefined;
    getPlayerDevices(playerIndex: number): InputDevice[];
    /** Null if the player has no connected device. */
    getPlayerInput(playerIndex: number): PlayerInput | null;

    // Input of any device
    isButtonPressed(button: ButtonName | number): boolean;
    isButtonJustPressed(button: ButtonName | number): boolean;
    isButtonJustReleased(button: ButtonName | number): boolean;
    /** In milliseconds, 0 if it's not pressed. */
    getButtonPressDuration(button: ButtonName | number): number;
    getAxis(axis: AxisName | number): number;
    getStick(stick?: StickName): StickValue;

    // Input of any device of a player
    isButtonPressedForPlayer(button: ButtonName | number, playerIndex: number): boolean;
    isButtonJustPressedForPlayer(button: ButtonName | number, playerIndex: number): boolean;
    isButtonJustReleasedForPlayer(button: ButtonName | number, playerIndex: number): boolean;
    getButtonPressDurationForPlayer(button: ButtonName | number, playerIndex: number): number;
    getAxisForPlayer(axis: AxisName | number, playerIndex: number): number;
    getStickForPlayer(stick: StickName | undefined, playerIndex: number): StickValue;

    /** Duration in milliseconds, magnitudes from 0 to 1. */
    vibrate(duration?: number, weakMagnitude?: number, strongMagnitude?: number): void;
    vibrateForPlayer(playerIndex: number, duration?: number, weakMagnitude?: number, strongMagnitude?: number): void;
}

// ---------- Devices ----------

export interface ButtonState {
    readonly pressed: boolean;
    readonly touched: boolean;
    /** From 0 to 1, for triggers. */
    readonly value: number;
}

export interface DeviceState {
    id: string;
    connected: boolean;
    timestamp: number;
    mapping: string;
    axes: number[];
    buttons: ButtonState[];
}

/** Extend it to add your own kind of device, with InputManager.addDevice(). */
export interface InputDevice extends EventEmitter<DeviceEvents> {}
export class InputDevice {
    constructor(id: string);

    readonly id: string;
    connected: boolean;
    timestamp: number;
    mapping: string;
    axes: number[];
    readonly buttons: ButtonState[];

    update(deltaTime: number): void;
    connect(): void;
    disconnect(): void;
    dispose(): void;
    getState(): DeviceState;
}

export interface OnScreenDeviceOptions {
    renderer: AbstractRenderer;
    /** Extra space around controls that still reacts to a thumb, 20 by default. */
    thumbRadius?: number;
    /** Shape of the sticks: 1.0 is a circle, 1.414 a square, 1.1 (default) a rounded square. */
    stickGateFactor?: number;
    /** Let a thumb that holds a joystick or a D-pad press the buttons it slides over, false by default. */
    stickPressesButtons?: boolean;
    /** Vibrate the phone when a button is pressed, or for how many milliseconds. False by default. */
    vibrateOnPress?: boolean | number;
    /** Hide the controls while the player uses a gamepad or a keyboard, until they touch the screen. False by default. */
    autoHide?: boolean;
}

export class OnScreenDevice extends InputDevice {
    constructor(options: OnScreenDeviceOptions & { inputManager?: InputManager });

    readonly renderer: AbstractRenderer;
    readonly controls: ReadonlyMap<string, ButtonControl | JoystickControl | DPadControl>;
    /** One for every finger on the canvas. */
    readonly activeTouches: ReadonlyMap<number | 'mouse', unknown>;
    thumbRadius: number;
    stickPressesButtons: boolean;
    vibrateOnPress: boolean | number;
    autoHide: boolean;
    /** Whether the controls are on the screen. Players can't press hidden controls. */
    get visible(): boolean;
    set visible(visible: boolean);

    createButton(options: ButtonOptions): ButtonControl;
    createJoystick(options: JoystickOptions): JoystickControl;
    /** Presses the DPAD_UP, DPAD_DOWN, DPAD_LEFT and DPAD_RIGHT buttons. */
    createDPad(options: DPadOptions): DPadControl;
    removeControl(controlId: string): void;

    /** While it's true the player drags the controls around, instead of pressing them. */
    get editing(): boolean;
    set editing(editing: boolean);
    /** What the player changed. It can be saved as JSON. */
    getLayout(): ControlLayout;
    /** Null puts every control back where the game wants it. */
    setLayout(layout: ControlLayout | null): void;
    setThumbRadius(radius: number): void;
}

export interface KeyboardDeviceOptions {
    /** Replaces the default keys. Add ...DefaultKeys to extend them. */
    keys?: KeyMap;
}

export class KeyboardDevice extends InputDevice {
    constructor(options?: KeyboardDeviceOptions);
}

export interface GamepadDeviceOptions {
    deadzone?: number;
    invertYAxis?: boolean;
}

export class GamepadDevice extends InputDevice {
    constructor(gamepad: Gamepad, options?: GamepadDeviceOptions);

    readonly gamepad: Gamepad;
    readonly gamepadIndex: number;
    /** Movements smaller than this are ignored, from 0 to 1. 0.1 by default. */
    deadzone: number;
    /** Gamepads report up as -1. True by default, so sticks read up as +1. */
    invertYAxis: boolean;

    /** Duration in milliseconds, magnitudes from 0 to 1. */
    vibrate(duration?: number, weakMagnitude?: number, strongMagnitude?: number): void;
}

// ---------- Touch controls ----------

/** A hex number like 0xff0000, or a string like '#ff0000'. */
export type Color = number | string;

export interface Position {
    x: number;
    y: number;
    z?: number;
}

export interface ControlOptions {
    /** Unique for the device. */
    id: string;
    position: Position;
    /** Radius, in world units. */
    size?: number;
    color?: Color;
    /** From 0 (invisible) to 1 (solid). */
    opacity?: number;
    /** False to create it hidden. */
    visible?: boolean;
}

export interface ButtonOptions extends ControlOptions {
    /** One of StandardMapping.buttons or any other index, 0 by default. */
    buttonIndex?: number;
    /** The short name of the button by default, eg: A or LB. '' for none. */
    label?: string;
    labelColor?: Color;
    /** Color while pressed, a lighter shade of color by default. */
    activeColor?: Color;
}

export interface JoystickOptions extends ControlOptions {
    /** Color of the knob, same as color by default. */
    knobColor?: Color;
    /** One of StandardMapping.axes, the left stick by default. */
    axisX?: number;
    axisY?: number;
    /** Movements smaller than this are ignored, from 0 to 1. 0.1 by default. */
    deadzone?: number;
    /** Overrides stickGateFactor of the device. */
    gateFactor?: number;
    /** Come to any thumb that lands in the area. */
    floating?: boolean;
    /** Where a floating joystick reacts, in fractions of the canvas. By default the half of its side. */
    area?: Partial<JoystickArea>;
    /** Get dragged along by a thumb that slides past it, false by default. */
    followThumb?: boolean;
    /** Only show a floating joystick while a thumb holds it, false by default. */
    hideUntilTouched?: boolean;
    /** Buttons that slices and taps press, none by default. */
    buttons?: Partial<Record<JoystickAction, ButtonName | number>>;
    /** How far a thumb goes before it's a slice, in pixels of the page. Less than that is a tap. 16 by default. */
    sliceDistance?: number;
    /** How long after a tap another one can land to be a double tap, in milliseconds. 300 by default. */
    doubleTapTime?: number;
}

export type SliceDirection = 'up' | 'down' | 'left' | 'right';
/** The second tap of a double one presses doubleTap, or tap if doubleTap has no button. */
export type JoystickAction = SliceDirection | 'tap' | 'doubleTap';

/** They come as soon as the browser says it, without waiting for InputManager.update(). Times are like performance.now(). */
export interface JoystickEvents {
    /** A thumb landed, moved or lifted. */
    change: StickValue & { axisX: number; axisY: number; time: number };
    /** A thumb went as far as sliceDistance, once for each touch. The time is when it got there. */
    slice: { direction: SliceDirection; time: number };
    /**
     * The thumb is gone. It was a tap if there is no direction, unless the browser or the game canceled it.
     * doubleTap is true for the second tap of a double one.
     */
    lift: { direction: SliceDirection | null; canceled: boolean; doubleTap: boolean; time: number };
}

/** Distances to the closest edges of the canvas, and the size relative to the one that the game set. */
export interface ControlPlace {
    left?: number;
    right?: number;
    top?: number;
    bottom?: number;
    scale?: number;
}

/** The place of every control that the player changed, by the id of the control. */
export type ControlLayout = Record<string, ControlPlace>;

/** The double arrows go after the tip of the normal ones. */
export type DPadDirection = 'up' | 'down' | 'left' | 'right' | 'doubleUp' | 'doubleDown' | 'doubleLeft' | 'doubleRight';

export interface DPadOptions extends ControlOptions {
    /** The arrows it has and the button of each one, the four of a gamepad by default. */
    buttons?: Partial<Record<DPadDirection, ButtonName | number>>;
    /** Of each arrow, relative to the others: 1.5 is half as big again. 1 by default. */
    sizes?: Partial<Record<DPadDirection, number>>;
    /** Color of the pressed directions, a lighter shade of color by default. */
    activeColor?: Color;
    /** Press two directions at once between them, true by default. */
    diagonals?: boolean;
    /** Let every finger press its own arrow, eg: to tap fast with both thumbs. False by default, only the first one does. */
    multiTouch?: boolean;
    /** Center that presses nothing, relative to the size. 0.2 by default. */
    deadzone?: number;
}

export interface JoystickArea {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

/** What controls show: touches (default), every device, or the devices of a player. */
export type VisualMode = 'touch-only' | 'all-inputs' | 'player-device';

export interface Control {
    readonly id: string;
    position: Position;
    size: number;
    /** From 0 (invisible) to 1 (solid), undefined for the default of the renderer. */
    get opacity(): number | undefined;
    set opacity(opacity: number);
    /** Players can't press a hidden control. It's also hidden while its device is. */
    get visible(): boolean;
    set visible(visible: boolean);
    /** Finger on the control, or null. */
    readonly touchId: number | 'mouse' | null;
    updateVisualState(visualMode?: VisualMode, playerIndex?: number): void;
}

export interface ButtonControl extends Control {
    readonly type: 'button';
    buttonIndex: number;
    readonly label: string;
    readonly labelColor: Color;
    color: Color;
    activeColor: Color;
    readonly isTouched: boolean;
}

export interface JoystickControl extends Control, EventEmitter<JoystickEvents> {
    readonly type: 'joystick';
    readonly axisX: number;
    readonly axisY: number;
    readonly color: Color;
    readonly knobColor: Color;
    deadzone: number;
    gateFactor: number;
    readonly floating: boolean;
    readonly hideUntilTouched: boolean;
    followThumb: boolean;
    area: JoystickArea;
    /** Index of the button of each slice and tap. */
    readonly buttons: Readonly<Partial<Record<JoystickAction, number>>>;
    sliceDistance: number;
    doubleTapTime: number;
    readonly currentValue: Readonly<StickValue>;
}

export interface DPadControl extends Control {
    readonly type: 'dpad';
    /** Of each arrow, relative to the others. The ones that are left out when setting it are 1. */
    get sizes(): Partial<Record<DPadDirection, number>>;
    set sizes(sizes: Partial<Record<DPadDirection, number>>);
    /** Index of the button of each arrow. */
    readonly buttons: Readonly<Partial<Record<DPadDirection, number>>>;
    color: Color;
    activeColor: Color;
    diagonals: boolean;
    multiTouch: boolean;
    deadzone: number;
}

// ---------- Renderers ----------

export interface WorldPosition {
    x: number;
    y: number;
    canvasId?: string | null;
}

/** A D-pad has a dpad-arm for each direction. */
export type VisualType = 'button' | 'joystick-base' | 'joystick-knob' | 'dpad-arm';

export interface VisualProperties {
    position?: Position;
    color?: Color;
    opacity?: number;
    /** Don't draw it while this is false. */
    visible?: boolean;
    /** Buttons and arms of a D-pad only. */
    size?: number;
    /** Buttons only. */
    label?: string;
    labelColor?: Color;
    scale?: number;
    /** Base of a joystick only. */
    innerRadius?: number;
    outerRadius?: number;
    /** Knob of a joystick only. */
    radius?: number;
    /** Arms of a D-pad only. */
    direction?: DPadDirection;
    /** Relative size of every arm of the same D-pad. */
    sizes?: Partial<Record<DPadDirection, number>>;
    pressed?: boolean;
}

/** Extend it to draw the controls with any other library. */
export class AbstractRenderer {
    constructor();

    /** Set it to true if y grows downwards in your world, like in a canvas. */
    yDown: boolean;

    /** Position in the world of a point of the screen, or null if there is none. */
    screenToWorld(screenX: number, screenY: number): WorldPosition | null;
    getCanvas(): HTMLCanvasElement;
    getCanvasForVisual(visual: any): HTMLCanvasElement;
    createVisual(type: VisualType, options: VisualProperties & { position: Position }): any;
    updateVisual(visual: any, properties: VisualProperties): void;
    removeVisual(visual: any): void;
    /** Called when the first finger lands on a control, and when the last one lifts. */
    setUITouchActive(active: boolean): void;
}

export class Canvas2DRenderer extends AbstractRenderer {
    constructor(canvas: HTMLCanvasElement);

    readonly canvas: HTMLCanvasElement;
    readonly pixelRatio: number;

    /** Size on the page, sharp on any screen. Use it instead of canvas.width and canvas.height. */
    setSize(width: number, height: number, pixelRatio?: number): void;
    render(): void;
}

/** Draws on several canvases, eg: one per player. */
export class CompositeCanvasRenderer extends AbstractRenderer {
    constructor();

    addCanvas(id: string, canvas: HTMLCanvasElement): void;
    /** Canvas for the controls created from now on. */
    setActiveCanvas(canvasId: string): void;
    /** Size on the page, sharp on any screen. Use it instead of canvas.width and canvas.height. */
    setSize(canvasId: string, width: number, height: number, pixelRatio?: number): void;
    getAllCanvases(): HTMLCanvasElement[];
    /** Calls back with every canvas added from now on. Returns a function to stop it. */
    onCanvasAdded(callback: (canvas: HTMLCanvasElement) => void): () => void;
    screenToWorldForCanvas(
        canvasId: string, screenX: number, screenY: number
    ): (WorldPosition & { withinBounds: boolean }) | null;
    render(): void;
}
