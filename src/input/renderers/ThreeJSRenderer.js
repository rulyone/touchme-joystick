import { AbstractRenderer } from "./AbstractRenderer.js";
import { traceDPadArm } from "./dpadArm.js";
import * as THREE from 'three';

const SEGMENTS = 64;
const LABEL_PIXELS = 256; // font size in the texture of a label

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
        const rect = this._getContentRect(this.renderer.domElement);
        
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
        mesh.visible = options.visible ?? true;
        mesh.userData.visualType = type;
        mesh.userData.direction = options.direction; // of the arm of a D-pad
        mesh.userData.sizes = options.sizes; // of every arm of the D-pad
        if (type === 'button' && options.label) {
            const label = this._createLabel(options.label, options.labelColor ?? 0xffffff, mesh.material.opacity);
            this._placeLabel(label, options.size);
            mesh.userData.label = label;
            mesh.add(label);
        }
        this.scene.add(mesh);
        return mesh;
    }
    
    // Returns null if the options don't include the size of the given type
    _createGeometry(type, { size, innerRadius, outerRadius, radius, direction, sizes }) {
        if (type === 'button' && size !== undefined) {
            return this._createButtonGeometry(size);
        }
        if (type === 'joystick-base' && outerRadius !== undefined) {
            return new THREE.RingGeometry(innerRadius, outerRadius, SEGMENTS);
        }
        if (type === 'joystick-knob' && radius !== undefined) {
            return new THREE.CircleGeometry(radius, SEGMENTS);
        }
        if (type === 'dpad-arm' && size !== undefined) {
            const shape = new THREE.Shape();
            traceDPadArm(shape, { direction, sizes }, 0, 0, size, this.yDown);
            return this._createArmGeometry(shape, size);
        }
        return null;
    }
    
    _createButtonGeometry(size) {
        return new THREE.CircleGeometry(size, SEGMENTS);
    }
    
    _createArmGeometry(shape, size) {
        return new THREE.ShapeGeometry(shape);
    }
    
    _createMaterial(type, options) {
        return new THREE.MeshBasicMaterial({
            color: new THREE.Color(options.color),
            transparent: true,
            opacity: options.opacity ?? (type === 'joystick-base' ? 0.5 : 0.7),
            side: THREE.DoubleSide
        });
    }
    
    // A plane with the text, for a button with a radius of 1
    _createLabel(text, color, opacity) {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const font = `bold ${LABEL_PIXELS}px Arial`;
        ctx.font = font;
        canvas.width = Math.ceil(ctx.measureText(text).width + LABEL_PIXELS * 0.2);
        canvas.height = LABEL_PIXELS * 1.5;
        
        // White is where the text goes, the material has the color
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#ffffff';
        ctx.font = font; // resizing the canvas resets it
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, canvas.width / 2, canvas.height / 2);
        
        return new THREE.Mesh(
            new THREE.PlaneGeometry(canvas.width / LABEL_PIXELS, canvas.height / LABEL_PIXELS),
            new THREE.MeshBasicMaterial({
                color: new THREE.Color(color),
                alphaMap: new THREE.CanvasTexture(canvas),
                transparent: true,
                opacity,
                depthWrite: false // or its empty parts would hide what's behind
            })
        );
    }
    
    // Right in front of a button of the given size
    _placeLabel(label, size) {
        label.scale.setScalar(size);
        label.position.z = size * 0.01;
    }
    
    updateVisual(visual, properties) {
        if (!visual) return;
        
        if (properties.color !== undefined && visual.material) {
            visual.material.color.set(properties.color);
        }
        
        if (properties.opacity !== undefined) {
            this._updateOpacity(visual.material, properties.opacity);
            this._updateOpacity(visual.userData.label?.material, properties.opacity);
        }
        
        if (properties.sizes !== undefined) {
            visual.userData.sizes = properties.sizes;
        }
        
        const { visualType, direction, sizes } = visual.userData;
        const geometry = this._createGeometry(visualType, { ...properties, direction, sizes });
        if (geometry) {
            visual.geometry.dispose();
            visual.geometry = geometry;
            
            if (visual.userData.label) {
                this._placeLabel(visual.userData.label, properties.size);
            }
        }
        
        if (properties.visible !== undefined) {
            visual.visible = properties.visible;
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
    
    _updateOpacity(material, opacity) {
        if (!material) return;
        
        material.opacity = opacity;
        if (!material.transparent) {
            material.transparent = true;
            material.needsUpdate = true;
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
        
        const label = visual.userData.label;
        if (label) {
            label.geometry.dispose();
            label.material.alphaMap.dispose();
            label.material.dispose();
        }
    }
}
