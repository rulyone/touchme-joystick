import { ThreeJSRenderer } from "./ThreeJSRenderer.js";
import * as THREE from 'three';

const PRESS_DEPTH = 10;
const THICKNESS = 0.3; // of a button, relative to its size
const ARM_THICKNESS = 0.15; // of a D-pad, relative to its size

// Same as ThreeJSRenderer, but buttons and D-pads are solid and sink when pressed.
// They need lights in the scene
export class ThreeJSRenderer3D extends ThreeJSRenderer {
    createVisual(type, options) {
        const mesh = super.createVisual(type, options);
        
        if (mesh && type === 'button') {
            mesh.rotation.x = Math.PI / 2; // Rotate to face camera
        }
        if (mesh && (type === 'button' || type === 'dpad-arm')) {
            // Store original Z position for press animation
            mesh.userData.originalZ = mesh.position.z;
            mesh.userData.isButton = true;
        }
        return mesh;
    }
    
    _createButtonGeometry(size) {
        return new THREE.CylinderGeometry(size, size, size * THICKNESS, 64);
    }
    
    _createArmGeometry(shape, size) {
        const depth = size * ARM_THICKNESS;
        const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
        return geometry.translate(0, 0, -depth / 2);
    }
    
    // On the top of the cylinder. That is y before the button is rotated to face the camera
    _placeLabel(label, size) {
        label.scale.setScalar(size);
        label.rotation.x = -Math.PI / 2;
        label.position.y = size * (THICKNESS / 2 + 0.01);
    }
    
    _createMaterial(type, options) {
        if (type !== 'button' && type !== 'dpad-arm') return super._createMaterial(type, options);
        
        return new THREE.MeshPhongMaterial({
            color: new THREE.Color(options.color),
            transparent: options.opacity !== undefined, // solid by default
            opacity: options.opacity ?? 1,
            shininess: 100,
            specular: 0x222222
        });
    }
    
    updateVisual(visual, properties) {
        if (visual?.userData.isButton && properties.position?.z !== undefined) {
            visual.userData.originalZ = properties.position.z;
        }
        super.updateVisual(visual, properties);
        
        if (visual && properties.pressed !== undefined) {
            this._setPressed(visual, properties.pressed);
        }
    }
    
    // Controls grow when pressed, here buttons sink and shrink slightly instead
    _updateScale(visual, scale) {
        if (!visual.userData.isButton) {
            super._updateScale(visual, scale);
            return;
        }
        
        this._setPressed(visual, scale > 1);
    }
    
    _setPressed(visual, pressed) {
        visual.position.z = visual.userData.originalZ - (pressed ? PRESS_DEPTH : 0);
        visual.scale.setScalar(pressed ? 0.95 : 1.0);
    }
}

// Name used before this class had its own
export { ThreeJSRenderer3D as ThreeJSRenderer };
