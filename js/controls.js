import * as THREE from 'three';

export class PlayerControls {
  constructor(camera, domElement, callbacks) {
    this.camera = camera;
    this.domElement = domElement;
    this.callbacks = callbacks;

    this.yaw = 0;
    this.pitch = 0;
    this.moveInput = { forward: 0, right: 0 };
    this.keys = {};
    this.isSprinting = false;
    this.isCrouching = false;
    this.isHoldingMine = false;
    this.mineTimer = 0;

    this.setupKeyboard();
    this.setupMouse();
    this.setupMobileTouch();
  }

  setupKeyboard() {
    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;

      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.isSprinting = true;
      if (e.code === 'ControlLeft' || e.code === 'KeyC') this.isCrouching = !this.isCrouching;
      if (e.code === 'Space') this.callbacks.onJump();
      if (e.code === 'KeyE') this.callbacks.onPlace();

      // Hotbar keys 1-5
      if (e.code.startsWith('Digit')) {
        const idx = parseInt(e.code.replace('Digit', ''), 10) - 1;
        if (idx >= 0 && idx <= 4) this.callbacks.onSelectSlot(idx);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.isSprinting = false;
    });
  }

  setupMouse() {
    this.domElement.addEventListener('click', () => {
      if (document.pointerLockElement !== this.domElement && window.innerWidth >= 900) {
        this.domElement.requestPointerLock?.();
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === this.domElement) {
        this.yaw -= e.movementX * 0.0022;
        this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - e.movementY * 0.0022));
      }
    });

    this.domElement.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.isHoldingMine = true;
        this.callbacks.onMine();
      } else if (e.button === 2) {
        this.callbacks.onPlace();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.isHoldingMine = false;
    });

    window.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('wheel', (e) => {
      this.callbacks.onScrollSlot(e.deltaY > 0 ? 1 : -1);
    });
  }

  setupMobileTouch() {
    // 1. Virtual Joystick
    const joyZone = document.getElementById('joystick-zone');
    const joyStick = document.getElementById('joystick-stick');
    let joyTouchId = null;

    joyZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      joyTouchId = e.changedTouches[0].identifier;
    });

    joyZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === joyTouchId) {
          const rect = joyZone.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const maxR = rect.width / 2;
          let dx = t.clientX - cx;
          let dy = t.clientY - cy;
          const dist = Math.hypot(dx, dy);
          if (dist > maxR) {
            dx = (dx / dist) * maxR;
            dy = (dy / dist) * maxR;
          }
          joyStick.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
          this.moveInput.right = dx / maxR;
          this.moveInput.forward = -dy / maxR;
        }
      }
    });

    const resetJoy = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyTouchId) {
          joyTouchId = null;
          joyStick.style.transform = 'translate(-50%, -50%)';
          this.moveInput.forward = 0;
          this.moveInput.right = 0;
        }
      }
    };
    joyZone.addEventListener('touchend', resetJoy);
    joyZone.addEventListener('touchcancel', resetJoy);

    // 2. Touch Camera Look
    const lookZone = document.getElementById('touch-look-zone');
    let lastTouch = null;

    lookZone.addEventListener('touchstart', (e) => {
      lastTouch = e.changedTouches[0];
    });

    lookZone.addEventListener('touchmove', (e) => {
      if (!lastTouch) return;
      for (const t of e.changedTouches) {
        if (t.identifier === lastTouch.identifier) {
          const dx = t.clientX - lastTouch.clientX;
          const dy = t.clientY - lastTouch.clientY;
          this.yaw -= dx * 0.0055;
          this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy * 0.0055));
          lastTouch = t;
        }
      }
    });

    // 3. Mobile Action Buttons (Hold Mine for Endless Clicking)
    const btnMine = document.getElementById('btn-mine');
    btnMine.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.isHoldingMine = true;
      this.callbacks.onMine();
    });
    btnMine.addEventListener('touchend', () => (this.isHoldingMine = false));

    document.getElementById('btn-place').addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.callbacks.onPlace();
    });

    document.getElementById('btn-jump').addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.callbacks.onJump();
    });

    const btnSprint = document.getElementById('btn-sprint');
    btnSprint.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.isSprinting = !this.isSprinting;
      btnSprint.style.background = this.isSprinting ? '#0d9488' : '';
    });
  }

  getMovementVector() {
    let f = this.moveInput.forward;
    let r = this.moveInput.right;

    if (this.keys['KeyW'] || this.keys['ArrowUp']) f += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) f -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) r += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) r -= 1;

    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);

    const forwardVec = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    const rightVec = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);

    const dir = new THREE.Vector3();
    dir.addScaledVector(forwardVec, f);
    dir.addScaledVector(rightVec, r);
    if (dir.lengthSq() > 1) dir.normalize();

    return dir;
  }

  updateEndlessMine(dt) {
    if (this.isHoldingMine) {
      this.mineTimer += dt;
      if (this.mineTimer >= 0.22) {
        this.mineTimer = 0;
        this.callbacks.onMine();
      }
    } else {
      this.mineTimer = 0;
    }
  }
}