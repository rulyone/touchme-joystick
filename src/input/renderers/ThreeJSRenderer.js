import { AbstractRenderer } from "./AbstractRenderer.js";
import * as THREE from 'three';

const SEGMENTS = 32;

// Draws flat controls on the Z=0 plane of a scene. Works with any orthographic or perspective camera
export class ThreeJSRenderer extends AbstractRenderer {
    constructor(scene, camera, renderer) {
        super();
        this.scene = scene;
        this.camera = camera;
        this.renderer = renderer;
        this._raycaster = new THREE.Raycaster();
        this._pointer = new THREE.Vector2();
    }
    
    // Point of the Z=0 plane under a screen position, or null if there is none
    screenToWorld(screenX, screenY) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        
        // Convert to normalized device coordinates (-1 to +1)
        this._pointer.set(
            ((screenX - rect.left) / rect.width) * 2 - 1,
            -((screenY - rect.top) / rect.height) * 2 + 1
        );
        this._raycaster.setFromCamera(this._pointer, this.camera);
        
        const { origin, direction } = this._raycaster.ray;
        const distance = -origin.z / direction.z;
        
        if (!Number.isFinite(distance)) return null; // looking along the plane
        
        // Behind a perspective camera means the touch missed the plane. Orthographic rays are parallel,
        // so there it's still the right point (eg: dragging past the edge with a tilted camera)
        if (distance < 0 && !this.camera.isOrthographicCamera) return null;
        
        return {
            x: origin.x + direction.x * distance,
            y: origin.y + direction.y * distance,
            canvasId: 'three'
        };
    }

    getAllCanvases() {
        return [this.renderer.domElement];
    }
    
    getCanvas() {
        return this.renderer.domElement;
    }
    
    createVisual(type, options) {
        const geometry = this._createGeometry(type, options);
        if (!geometry) return null;
        
        const mesh = new THREE.Mesh(geometry, this._createMaterial(type, options));
        mesh.position.set(options.position.x, options.position.y, options.position.z || 0);
        mesh.userData.visualType = type;
        this.scene.add(mesh);
        return mesh;
    }
    
    // Returns null if the options don't include the size of the given type
    _createGeometry(type, { size, innerRadius, outerRadius, radius }) {
        if (type === 'button' && size !== undefined) {
            return this._createButtonGeometry(size);
        }
        if (type === 'joystick-base' && outerRadius !== undefined) {
            return new THREE.RingGeometry(innerRadius, outerRadius, SEGMENTS);
        }
        if (type === 'joystick-knob' && radius !== undefined) {
            return new THREE.CircleGeometry(radius, SEGMENTS);
        }
        return null;
    }
    
    _createButtonGeometry(size) {
        return new THREE.CircleGeometry(size, SEGMENTS);
    }
    
    _createMaterial(type, options) {
        return new THREE.MeshBasicMaterial({
            color: new THREE.Color(options.color),
            transparent: true,
            opacity: options.opacity || (type === 'joystick-base' ? 0.5 : 0.7),
            side: THREE.DoubleSide
        });
    }
    
    updateVisual(visual, properties) {
        if (!visual) return;
        
        if (properties.color !== undefined && visual.material) {
            visual.material.color.set(properties.color);
        }
        
        const geometry = this._createGeometry(visual.userData.visualType, properties);
        if (geometry) {
            visual.geometry.dispose();
            visual.geometry = geometry;
        }
        
        if (properties.scale !== undefined) {
            this._updateScale(visual, properties.scale);
        }
        
        if (properties.position) {
            visual.position.set(
                properties.position.x,
                properties.position.y,
                properties.position.z ?? visual.position.z
            );
        }
    }
    
    _updateScale(visual, scale) {
        visual.scale.setScalar(scale);
    }
    
    removeVisual(visual) {
        if (!visual) return;
        
        this.scene.remove(visual);
        visual.geometry?.dispose();
        visual.material?.dispose();
    }
}
