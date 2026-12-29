import { ThreeJSRenderer } from "./ThreeJSRenderer.js";
import * as THREE from 'three';

const PRESS_DEPTH = 10;

// Same as ThreeJSRenderer, but buttons are solid cylinders that sink when pressed.
// They need lights in the scene
export class ThreeJSRenderer3D extends ThreeJSRenderer {
    createVisual(type, options) {
        const mesh = super.createVisual(type, options);
        
        if (mesh && type === 'button') {
            mesh.rotation.x = Math.PI / 2; // Rotate to face camera
            // Store original Z position for press animation
            mesh.userData.originalZ = mesh.position.z;
            mesh.userData.isButton = true;
        }
        return mesh;
    }
    
    _createButtonGeometry(size) {
        return new THREE.CylinderGeometry(size, size, size * 0.3, 32);
    }
    
    _createMaterial(type, options) {
        if (type !== 'button') return super._createMaterial(type, options);
        
        return new THREE.MeshPhongMaterial({
            color: new THREE.Color(options.color),
            shininess: 100,
            specular: 0x222222
        });
    }
    
    updateVisual(visual, properties) {
        if (visual?.userData.isButton && properties.position?.z !== undefined) {
            visual.userData.originalZ = properties.position.z;
        }
        super.updateVisual(visual, properties);
    }
    
    // Controls grow when pressed, here buttons sink and shrink slightly instead
    _updateScale(visual, scale) {
        if (!visual.userData.isButton) {
            super._updateScale(visual, scale);
            return;
        }
        
        const pressed = scale > 1;
        visual.position.z = visual.userData.originalZ - (pressed ? PRESS_DEPTH : 0);
        visual.scale.setScalar(pressed ? 0.95 : 1.0);
    }
}

// Name used before this class had its own
export { ThreeJSRenderer3D as ThreeJSRenderer };
