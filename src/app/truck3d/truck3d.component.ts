import { Component, ElementRef, ViewChild, AfterViewInit, OnDestroy } from '@angular/core';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import gsap from 'gsap';
@Component({
  selector: 'app-truck3d',
  templateUrl: './truck3d.component.html',
  styleUrls: ['./truck3d.component.scss']
})
export class Truck3dComponent implements AfterViewInit, OnDestroy {
  @ViewChild('rendererContainer') container!: ElementRef;
  scene = new THREE.Scene();
  camera!: THREE.PerspectiveCamera;
  renderer!: THREE.WebGLRenderer;
  controls!: OrbitControls;
  timeline!: gsap.core.Timeline;
  truckLength = 60;
  truckWidth = 20;
  truckHeight = 15;
  speedMultiplier = 1;
  boxes: THREE.Mesh[] = [];
  boxDataMap = new Map<THREE.Mesh, { width: number; height: number; depth: number; route: number; routeName: string; index: number }>();
  emptySpaceMeshes: THREE.Object3D[] = [];
  showEmptySpace = true;
  trailerWalls: THREE.Mesh[] = [];
  trailerWallMat!: THREE.MeshStandardMaterial;
  xrayMode = true;  // start with see-through for loading view
  leftDoor!: THREE.Group;
  rightDoor!: THREE.Group;
  doorsOpen = false;
  humanGroup!: THREE.Group;
  humanMixer: THREE.AnimationMixer | null = null;
  humanClock = new THREE.Clock();
  humanModelLoaded = false;
  walkAction: THREE.AnimationAction | null = null;
  progress = 0;
  utilization = 0;
  totalVolume = this.truckLength * this.truckWidth * this.truckHeight;
  usedVolume = 0;
  emptyVolume = 0;
  maxFilledX = 0;
  maxFilledY = 0;
  maxFilledZ = 0;

  // Hover & click
  raycaster = new THREE.Raycaster();
  mouse = new THREE.Vector2();
  hoveredBox: THREE.Mesh | null = null;
  selectedBox: THREE.Mesh | null = null;
  hoveredBoxData: { width: number; height: number; depth: number; route: number; routeName: string; index: number } | null = null;
  selectedBoxData: { width: number; height: number; depth: number; route: number; routeName: string; index: number } | null = null;
  tooltipX = 0;
  tooltipY = 0;
  originalColors = new Map<THREE.Mesh, number>();

  private onMouseMoveBound = this.onMouseMove.bind(this);
  private onClickBound = this.onClick.bind(this);
  routes = [
    { id: 1, name: 'Hyderabad', color: 0xff0000 },
    { id: 2, name: 'Vijayawada', color: 0x00ff00 },
    { id: 3, name: 'Visakhapatnam', color: 0x0000ff }
  ];
  boxesData = [
    { width: 3, height: 3, depth: 3, quantity: 50, route: 3 },
    { width: 3, height: 3, depth: 3, quantity: 50, route: 2 },
    { width: 3, height: 3, depth: 3, quantity: 50, route: 1 }
  ];
  ngAfterViewInit() {
    this.initScene();
    this.createTruck();
    this.loadBoxes();
    this.animate();
    this.container.nativeElement.addEventListener('mousemove', this.onMouseMoveBound);
    this.container.nativeElement.addEventListener('click', this.onClickBound);
  }

  ngOnDestroy() {
    this.container.nativeElement.removeEventListener('mousemove', this.onMouseMoveBound);
    this.container.nativeElement.removeEventListener('click', this.onClickBound);
  }
  initScene() {
    const width = this.container.nativeElement.clientWidth;
    const height = 800;
    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 1000);
    this.camera.position.set(-90, 35, 50);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(width, height);
    this.renderer.setClearColor(0xe0e0e0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.nativeElement.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    // Ambient light
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(ambient);
    // Main directional light (sun)
    const mainLight = new THREE.DirectionalLight(0xffffff, 1);
    mainLight.position.set(50, 80, 50);
    mainLight.castShadow = true;
    mainLight.shadow.camera.left = -100;
    mainLight.shadow.camera.right = 100;
    mainLight.shadow.camera.top = 100;
    mainLight.shadow.camera.bottom = -100;
    this.scene.add(mainLight);
    // Fill light
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.4);
    fillLight.position.set(-50, 40, -50);
    this.scene.add(fillLight);
    // Hemisphere light for better color
    const hemiLight = new THREE.HemisphereLight(0xddeeff, 0x0f0e0d, 0.3);
    this.scene.add(hemiLight);
  }
  createTruck() {
    const W = this.truckWidth;
    const H = this.truckHeight;
    const L = this.truckLength;
    const floorY = 0;            // bottom of cargo area
    const trailerX = 0;          // center of trailer at origin
    const cabinGap = 2;
    const cabinBackX = -L / 2 - cabinGap;

    // ---- shared materials ----
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.8, roughness: 0.5 });
    const cabinCol = new THREE.MeshStandardMaterial({ color: 0xB71C1C, metalness: 0.6, roughness: 0.35 });
    const bumperCol = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8, roughness: 0.3 });

    // ================= CABIN (CAB-OVER-ENGINE / FLAT FRONT) =================
    const cabW = W * 0.65;
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.95, roughness: 0.08 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x87CEEB, transparent: true, opacity: 0.35, metalness: 0.9, roughness: 0.05, side: THREE.DoubleSide
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.7, roughness: 0.4 });
    const cabDarkRed = new THREE.MeshStandardMaterial({ color: 0x8B0000, metalness: 0.6, roughness: 0.35 });

    // COE cab — no separate hood, flat front, compact
    const coeCabLen = 12;
    const coeCabH = 13;
    const coeBaseY = 2.5;
    const coeFrontX = cabinBackX - coeCabLen;
    const coeCabCenterX = cabinBackX - coeCabLen / 2;
    const coeTopY = coeBaseY + coeCabH;

    // Chassis frame
    const chassisLen = coeCabLen + cabinGap + 3;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(chassisLen, 1.2, cabW * 0.5), dark);
    chassis.position.set(coeFrontX + chassisLen / 2 - 1, 1.5, 0);
    this.scene.add(chassis);

    // Lower body (wider base with engine)
    const lowerH = 5;
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(coeCabLen, lowerH, cabW + 1), cabinCol);
    lowerBody.position.set(coeCabCenterX, coeBaseY + lowerH / 2, 0);
    this.scene.add(lowerBody);

    // Upper body (cabin greenhouse)
    const upperH = coeCabH - lowerH;
    const upperBody = new THREE.Mesh(new THREE.BoxGeometry(coeCabLen - 0.5, upperH, cabW), cabinCol);
    upperBody.position.set(coeCabCenterX, coeBaseY + lowerH + upperH / 2, 0);
    this.scene.add(upperBody);

    // Horizontal cream stripe (like reference image)
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf5e6c8, metalness: 0.3, roughness: 0.5 });
    const frontStripe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.5, cabW - 1), stripeMat);
    frontStripe.position.set(coeFrontX - 0.05, coeBaseY + lowerH - 0.5, 0);
    this.scene.add(frontStripe);
    [1, -1].forEach(s => {
      const sideStripe = new THREE.Mesh(new THREE.BoxGeometry(coeCabLen - 1, 1.5, 0.15), stripeMat);
      sideStripe.position.set(coeCabCenterX, coeBaseY + lowerH - 0.5, s * (cabW / 2 + 0.08));
      this.scene.add(sideStripe);
    });

    // Roof
    const roofH = 0.8;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(coeCabLen + 0.3, roofH, cabW + 0.8), cabDarkRed);
    roof.position.set(coeCabCenterX, coeTopY + roofH / 2, 0);
    this.scene.add(roof);

    // Windshield (large flat front — COE style)
    const wsH = upperH - 1.5;
    const wsW = cabW - 3;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.2, wsH, wsW), glassMat);
    windshield.position.set(coeFrontX - 0.1, coeBaseY + lowerH + upperH / 2 + 0.5, 0);
    this.scene.add(windshield);
    // Windshield frame
    const wsFrameTop = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.5, wsW + 1), frameMat);
    wsFrameTop.position.set(coeFrontX - 0.1, coeBaseY + lowerH + wsH + 0.5, 0);
    this.scene.add(wsFrameTop);
    const wsFrameBot = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.5, wsW + 1), frameMat);
    wsFrameBot.position.set(coeFrontX - 0.1, coeBaseY + lowerH + 0.5, 0);
    this.scene.add(wsFrameBot);
    const wsDivider = new THREE.Mesh(new THREE.BoxGeometry(0.25, wsH, 0.4), frameMat);
    wsDivider.position.set(coeFrontX - 0.1, coeBaseY + lowerH + upperH / 2 + 0.5, 0);
    this.scene.add(wsDivider);
    [1, -1].forEach(s => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.25, wsH + 1, 0.5), frameMat);
      pillar.position.set(coeFrontX - 0.1, coeBaseY + lowerH + upperH / 2 + 0.5, s * wsW / 2);
      this.scene.add(pillar);
    });

    // Side windows
    [1, -1].forEach(s => {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(coeCabLen * 0.5, wsH * 0.7, 0.15), glassMat);
      sw.position.set(coeCabCenterX + 1, coeBaseY + lowerH + upperH / 2 + 0.3, s * cabW / 2);
      this.scene.add(sw);
      const swTop = new THREE.Mesh(new THREE.BoxGeometry(coeCabLen * 0.55, 0.3, 0.2), frameMat);
      swTop.position.set(coeCabCenterX + 1, coeBaseY + lowerH + wsH * 0.7 + 0.5, s * cabW / 2);
      this.scene.add(swTop);
      const swBot = new THREE.Mesh(new THREE.BoxGeometry(coeCabLen * 0.55, 0.3, 0.2), frameMat);
      swBot.position.set(coeCabCenterX + 1, coeBaseY + lowerH + 0.8, s * cabW / 2);
      this.scene.add(swBot);
    });

    // Rear window
    const rearWin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3, cabW - 5), glassMat);
    rearWin.position.set(cabinBackX + 0.05, coeTopY - 3, 0);
    this.scene.add(rearWin);

    // Grill (lower front face — below windshield)
    const grillH = lowerH - 2;
    const grillW = cabW - 2;
    const grillBg = new THREE.Mesh(new THREE.BoxGeometry(0.3, grillH, grillW),
      new THREE.MeshStandardMaterial({ color: 0x0a0a0a, metalness: 0.85, roughness: 0.2 }));
    grillBg.position.set(coeFrontX - 0.15, coeBaseY + grillH / 2 + 0.5, 0);
    this.scene.add(grillBg);
    const grillFrame = new THREE.Mesh(new THREE.BoxGeometry(0.15, grillH + 0.5, grillW + 0.5), chromeMat);
    grillFrame.position.set(coeFrontX - 0.05, coeBaseY + grillH / 2 + 0.5, 0);
    this.scene.add(grillFrame);
    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, grillW - 1), chromeMat);
      bar.position.set(coeFrontX - 0.25, coeBaseY + grillH / 2 + 0.5 + i * 0.6, 0);
      this.scene.add(bar);
    }

    // Headlights
    const hlMat = new THREE.MeshStandardMaterial({
      color: 0xffffee, emissive: 0xffffaa, emissiveIntensity: 0.8, metalness: 0.9, roughness: 0.05
    });
    [1, -1].forEach(s => {
      const hlHouse = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2, 2.5),
        new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.85, roughness: 0.2 }));
      hlHouse.position.set(coeFrontX - 0.2, coeBaseY + 2.5, s * (cabW / 2 - 0.3));
      this.scene.add(hlHouse);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 2.2), hlMat);
      hl.position.set(coeFrontX - 0.35, coeBaseY + 2.5, s * (cabW / 2 - 0.3));
      this.scene.add(hl);
    });

    // Turn signals
    const turnMat = new THREE.MeshStandardMaterial({ color: 0xffaa00, emissive: 0xff8800, emissiveIntensity: 0.5 });
    [1, -1].forEach(s => {
      const turn = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 2), turnMat);
      turn.position.set(coeFrontX - 0.35, coeBaseY + 1.2, s * (cabW / 2 - 0.3));
      this.scene.add(turn);
    });

    // Front bumper
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.5, cabW + 2), chromeMat);
    fBumper.position.set(coeFrontX - 0.8, coeBaseY - 0.3, 0);
    this.scene.add(fBumper);

    // Mirrors
    [1, -1].forEach(s => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 2.5), dark);
      arm.position.set(coeFrontX + 0.5, coeTopY - 2, s * (cabW / 2 + 1.5));
      this.scene.add(arm);
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.5, 0.15), dark);
      bracket.position.set(coeFrontX + 0.5, coeTopY - 3.2, s * (cabW / 2 + 2.5));
      this.scene.add(bracket);
      const mirrorFace = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.15),
        new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.8, roughness: 0.3 }));
      mirrorFace.position.set(coeFrontX + 0.5, coeTopY - 3.2, s * (cabW / 2 + 2.7));
      this.scene.add(mirrorFace);
    });

    // Exhaust (single, behind cab)
    const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 6, 10), dark);
    exh.position.set(cabinBackX + 0.3, coeBaseY + 5, cabW / 2 + 0.8);
    this.scene.add(exh);

    // Fuel tank
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 5, 14), dark);
    tank.rotation.z = Math.PI / 2;
    tank.position.set(coeCabCenterX, 3, -(cabW / 2 + 1.2));
    this.scene.add(tank);
    [-1.5, 1.5].forEach(off => {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.8, 0.2), chromeMat);
      strap.position.set(coeCabCenterX + off, 3, -(cabW / 2 + 1.2));
      this.scene.add(strap);
    });

    // Steps
    [1, -1].forEach(s => {
      const step = new THREE.Mesh(new THREE.BoxGeometry(3, 0.3, 1.5), dark);
      step.position.set(coeCabCenterX + 2, 2.8, s * (cabW / 2 + 0.6));
      this.scene.add(step);
    });

    // Door lines & handles
    [1, -1].forEach(s => {
      const doorV = new THREE.Mesh(new THREE.BoxGeometry(0.05, coeCabH - 2, 0.05),
        new THREE.MeshStandardMaterial({ color: 0x900000 }));
      doorV.position.set(coeCabCenterX + 2, coeBaseY + coeCabH / 2, s * (cabW / 2 + 0.02));
      this.scene.add(doorV);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(1, 0.35, 0.25), chromeMat);
      handle.position.set(coeCabCenterX + 3, coeBaseY + coeCabH / 2, s * (cabW / 2 + 0.12));
      this.scene.add(handle);
    });

    // Cab marker lights
    const markerMat = new THREE.MeshStandardMaterial({
      color: 0xff6600, emissive: 0xff4400, emissiveIntensity: 0.8
    });
    for (let i = -2; i <= 2; i++) {
      const ml = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), markerMat);
      ml.position.set(coeFrontX, coeTopY + roofH + 0.15, i * (cabW / 5));
      this.scene.add(ml);
    }

    // ================= TRAILER (ENCLOSED BOX TRAILER) =================
    const tMidX = trailerX;
    const tLeft  = -L / 2;
    const tRight =  L / 2;

    // — trailer undercarriage
    const tChassis = new THREE.Mesh(new THREE.BoxGeometry(L + 4, 1.2, 6), dark);
    tChassis.position.set(tMidX, 1.5, 0);
    this.scene.add(tChassis);

    // — cargo floor
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x8B7355, metalness: 0.1, roughness: 0.9 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(L, 0.4, W), floorMat);
    floor.position.set(tMidX, floorY + 0.2, 0);
    this.scene.add(floor);

    // — trailer wall material (stored for toggling transparency)
    this.trailerWallMat = new THREE.MeshStandardMaterial({
      color: 0xeeeeee, metalness: 0.35, roughness: 0.35,
      transparent: true, opacity: this.xrayMode ? 0.15 : 0.88, side: THREE.DoubleSide,
      depthWrite: !this.xrayMode
    });
    const trailerWhite = this.trailerWallMat;
    const trailerTrim = new THREE.MeshStandardMaterial({ color: 0x444444, metalness: 0.7, roughness: 0.3 });
    this.trailerWalls = [];

    // — side walls (solid panels with thickness)
    [1, -1].forEach(s => {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(L, H, 0.3), trailerWhite);
      sideWall.position.set(tMidX, H / 2 + 0.4, s * W / 2);
      this.scene.add(sideWall);
      this.trailerWalls.push(sideWall);
    });

    // — top wall (roof panel)
    const topWall = new THREE.Mesh(new THREE.BoxGeometry(L, 0.3, W), trailerWhite);
    topWall.position.set(tMidX, H + 0.4, 0);
    this.scene.add(topWall);
    this.trailerWalls.push(topWall);

    // — front wall (between cab and cargo)
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, H, W), trailerWhite);
    frontWall.position.set(tLeft, H / 2 + 0.4, 0);
    this.scene.add(frontWall);
    this.trailerWalls.push(frontWall);

    // — structural frame (corner posts, rails — dark trim)
    const edgeR = 0.4;
    // Vertical corner posts
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(edgeR, H + 0.5, edgeR), trailerTrim);
      post.position.set(tMidX + sx * L / 2, H / 2 + 0.4, sz * W / 2);
      this.scene.add(post);
    });

    // Side vertical ribs (3 per side for corrugated look)
    for (let i = 1; i <= 4; i++) {
      const ribX = tLeft + i * (L / 5);
      [1, -1].forEach(s => {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.15, H - 0.5, 0.15), trailerTrim);
        rib.position.set(ribX, H / 2 + 0.4, s * W / 2);
        this.scene.add(rib);
      });
    }

    // Horizontal top rails (length)
    [-1, 1].forEach(sz => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(L, edgeR, edgeR), trailerTrim);
      rail.position.set(tMidX, H + 0.55, sz * W / 2);
      this.scene.add(rail);
    });
    // Horizontal top rails (width)
    [-1, 1].forEach(sx => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(edgeR, edgeR, W + 0.5), trailerTrim);
      rail.position.set(tMidX + sx * L / 2, H + 0.55, 0);
      this.scene.add(rail);
    });
    // Bottom rails (length)
    [-1, 1].forEach(sz => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(L, edgeR * 0.8, edgeR), trailerTrim);
      rail.position.set(tMidX, 0.35, sz * W / 2);
      this.scene.add(rail);
    });
    // Bottom rail (width — front)
    const bwf = new THREE.Mesh(new THREE.BoxGeometry(edgeR, edgeR * 0.8, W), trailerTrim);
    bwf.position.set(tLeft, 0.35, 0);
    this.scene.add(bwf);

    // Mid-height belt line on sides
    [-1, 1].forEach(sz => {
      const beltLine = new THREE.Mesh(new THREE.BoxGeometry(L, 0.2, 0.2), trailerTrim);
      beltLine.position.set(tMidX, H * 0.5 + 0.4, sz * W / 2);
      this.scene.add(beltLine);
    });

    // Roof center beam
    const roofBeam = new THREE.Mesh(new THREE.BoxGeometry(L, 0.2, 0.3), trailerTrim);
    roofBeam.position.set(tMidX, H + 0.6, 0);
    this.scene.add(roofBeam);

    // — red stripe along bottom of trailer (matches cab color)
    [1, -1].forEach(s => {
      const redStripe = new THREE.Mesh(new THREE.BoxGeometry(L - 1, 1.2, 0.15), cabinCol);
      redStripe.position.set(tMidX, 1.2, s * (W / 2 + 0.15));
      this.scene.add(redStripe);
    });

    // — rear door frame (static frame around the opening)
    const rearFrameMat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.7, roughness: 0.35 });
    // Top rail
    const rdt = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, W + 0.6), rearFrameMat);
    rdt.position.set(tRight + 0.3, H + 0.4, 0);
    this.scene.add(rdt);
    // Bottom rail
    const rdb = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, W + 0.6), rearFrameMat);
    rdb.position.set(tRight + 0.3, 0.4, 0);
    this.scene.add(rdb);
    // Side posts (hinge posts)
    [1, -1].forEach(s => {
      const rdPost = new THREE.Mesh(new THREE.BoxGeometry(0.6, H, 0.6), rearFrameMat);
      rdPost.position.set(tRight + 0.3, H / 2 + 0.4, s * W / 2);
      this.scene.add(rdPost);
    });

    // — ANIMATED REAR DOORS (two swing doors)
    const doorMat = new THREE.MeshStandardMaterial({
      color: 0xdddddd, metalness: 0.35, roughness: 0.35, side: THREE.DoubleSide
    });
    const doorHandleMat = new THREE.MeshStandardMaterial({ color: 0xbbbbbb, metalness: 0.9, roughness: 0.15 });
    const doorW = W / 2;  // each door is half the trailer width
    const doorH = H - 0.5;
    const doorThick = 0.25;

    // LEFT DOOR (pivots on +Z side = left hinge post)
    this.leftDoor = new THREE.Group();
    this.leftDoor.position.set(tRight + 0.3, H / 2 + 0.4, W / 2); // pivot at left hinge
    // Door panel (offset so it swings from the hinge edge)
    const leftPanel = new THREE.Mesh(new THREE.BoxGeometry(doorThick, doorH, doorW), doorMat);
    leftPanel.position.set(0, 0, -doorW / 2); // offset toward center
    this.leftDoor.add(leftPanel);
    // Left door handle
    const leftHandle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 1.2), doorHandleMat);
    leftHandle.position.set(0.2, 0, -doorW + 1);
    this.leftDoor.add(leftHandle);
    // Left door lock bar (vertical bar)
    const leftLockBar = new THREE.Mesh(new THREE.BoxGeometry(0.15, doorH * 0.8, 0.15), rearFrameMat);
    leftLockBar.position.set(0.15, 0, -doorW + 0.5);
    this.leftDoor.add(leftLockBar);
    // Left door hinges
    [-doorH * 0.35, 0, doorH * 0.35].forEach(yOff => {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.8, 8), rearFrameMat);
      hinge.position.set(0, yOff, -0.1);
      this.leftDoor.add(hinge);
    });
    this.scene.add(this.leftDoor);

    // RIGHT DOOR (pivots on -Z side = right hinge post)
    this.rightDoor = new THREE.Group();
    this.rightDoor.position.set(tRight + 0.3, H / 2 + 0.4, -W / 2); // pivot at right hinge
    // Door panel
    const rightPanel = new THREE.Mesh(new THREE.BoxGeometry(doorThick, doorH, doorW), doorMat);
    rightPanel.position.set(0, 0, doorW / 2); // offset toward center
    this.rightDoor.add(rightPanel);
    // Right door handle
    const rightHandle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 1.2), doorHandleMat);
    rightHandle.position.set(0.2, 0, doorW - 1);
    this.rightDoor.add(rightHandle);
    // Right door lock bar
    const rightLockBar = new THREE.Mesh(new THREE.BoxGeometry(0.15, doorH * 0.8, 0.15), rearFrameMat);
    rightLockBar.position.set(0.15, 0, doorW - 0.5);
    this.rightDoor.add(rightLockBar);
    // Right door hinges
    [-doorH * 0.35, 0, doorH * 0.35].forEach(yOff => {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.8, 8), rearFrameMat);
      hinge.position.set(0, yOff, 0.1);
      this.rightDoor.add(hinge);
    });
    this.scene.add(this.rightDoor);

    // — taillights
    const tlMat = new THREE.MeshStandardMaterial({
      color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 1, metalness: 0.95, roughness: 0.05
    });
    [1, -1].forEach(s => {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2, 4), tlMat);
      tl.position.set(tRight + 0.5, 3, s * (W / 2 - 2));
      this.scene.add(tl);
    });

    // — rear bumper & ICC bar
    const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.5, W + 2), bumperCol);
    rBumper.position.set(tRight + 1, 1.5, 0);
    this.scene.add(rBumper);
    const icc = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, W - 4), bumperCol);
    icc.position.set(tRight + 0.8, 0.5, 0);
    this.scene.add(icc);

    // — marker lights on top rear
    [-1, 0, 1].forEach(i => {
      const ml = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xff6600, emissive: 0xff4400, emissiveIntensity: 0.8 }));
      ml.position.set(tRight + 0.4, H + 0.7, i * 6);
      this.scene.add(ml);
    });

    // — side marker lights along bottom
    for (let i = 0; i < 4; i++) {
      [1, -1].forEach(s => {
        const sml = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 0.15),
          new THREE.MeshStandardMaterial({ color: 0xff6600, emissive: 0xff4400, emissiveIntensity: 0.6 }));
        sml.position.set(tLeft + 8 + i * 14, 0.6, s * (W / 2 + 0.2));
        this.scene.add(sml);
      });
    }

    // ===== WHEELS =====
    this.createWheels(coeFrontX, coeCabLen + cabinGap, tLeft);

    // ===== HUMAN WORKER =====
    this.createHuman();
  }
  createWheels(cabinFrontX: number, tractorTotalLen: number, trailerLeftX: number) {
    const W = this.truckWidth;
    const L = this.truckLength;
    const wheelR = 3;
    const wheelW = 2.2;
    const cabinBackX = cabinFrontX + tractorTotalLen;

    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, metalness: 0.1, roughness: 0.9 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 0.9, roughness: 0.2 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.95, roughness: 0.1 });

    const cabW = W * 0.65;  // match cabin width

    const positions = [
      // TRACTOR front steering (single) — under front of COE cab
      { x: cabinFrontX + 2, z:  cabW / 2 + 1.5, dbl: false },
      { x: cabinFrontX + 2, z: -cabW / 2 - 1.5, dbl: false },
      // TRACTOR rear drive (dual) — near back of cab
      { x: cabinBackX - 2, z:  cabW / 2 + 1.5, dbl: true },
      { x: cabinBackX - 2, z: -cabW / 2 - 1.5, dbl: true },
      // TRAILER rear tandem 1 (dual) — aligned with trailer width
      { x: trailerLeftX + L - 10, z:  W / 2 + 1.5, dbl: true },
      { x: trailerLeftX + L - 10, z: -W / 2 - 1.5, dbl: true },
      // TRAILER rear tandem 2 (dual)
      { x: trailerLeftX + L - 4, z:  W / 2 + 1.5, dbl: true },
      { x: trailerLeftX + L - 4, z: -W / 2 - 1.5, dbl: true },
    ];

    positions.forEach(p => {
      if (p.dbl) {
        this.createSingleWheel(p.x, wheelR, p.z - 1.3, wheelW, tireMat, rimMat, hubMat);
        this.createSingleWheel(p.x, wheelR, p.z + 1.3, wheelW, tireMat, rimMat, hubMat);
      } else {
        this.createSingleWheel(p.x, wheelR, p.z, wheelW, tireMat, rimMat, hubMat);
      }
    });

  }
  createSingleWheel(x: number, radius: number, z: number, width: number, tireMaterial: THREE.Material, rimMaterial: THREE.Material, hubCapMaterial: THREE.Material) {
    // Tire
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, width, 32),
      tireMaterial
    );
    tire.rotation.x = Math.PI / 2;
    tire.position.set(x, radius, z);
    this.scene.add(tire);
    // Tire sidewall
    const sidewall = new THREE.Mesh(
      new THREE.CylinderGeometry(radius - 0.3, radius - 0.3, width + 0.2, 32),
      new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.2, roughness: 0.85 })
    );
    sidewall.rotation.x = Math.PI / 2;
    sidewall.position.set(x, radius, z);
    this.scene.add(sidewall);
    // Rim
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.7, radius * 0.7, width - 0.5, 16),
      rimMaterial
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, radius, z);
    this.scene.add(rim);
    // Hub cap
    const hubCap = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.3, radius * 0.3, width - 0.3, 16),
      hubCapMaterial
    );
    hubCap.rotation.x = Math.PI / 2;
    hubCap.position.set(x, radius, z);
    this.scene.add(hubCap);
    // Lug nuts
    const lugNutMaterial = new THREE.MeshStandardMaterial({
      color: 0x444444,
      metalness: 0.9,
      roughness: 0.3
    });
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const lugNut = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 0.5, 6),
        lugNutMaterial
      );
      lugNut.rotation.x = Math.PI / 2;
      const lugRadius = radius * 0.5;
      lugNut.position.set(
        x + Math.cos(angle) * lugRadius,
        radius + Math.sin(angle) * lugRadius,
        z
      );
      this.scene.add(lugNut);
    }
  }

  createHuman() {
    this.humanGroup = new THREE.Group();
    this.humanGroup.position.set(55, 0, 0);
    this.humanGroup.rotation.y = -Math.PI / 2;
    this.scene.add(this.humanGroup);

    // Try loading GLB model from assets/models/Worker.glb
    // Downloaded from https://poly.pizza/m/Yg2bQZO6Hj
    const loader = new GLTFLoader();
    loader.load(
      'assets/models/Worker.glb',
      (gltf) => {
        // SUCCESS — GLB model loaded
        const model = gltf.scene;

        // Auto-scale model to ~6 units tall
        const box = new THREE.Box3().setFromObject(model);
        const modelHeight = box.max.y - box.min.y;
        const desiredHeight = 6;
        const scale = desiredHeight / modelHeight;
        model.scale.setScalar(scale);

        // Center model at feet
        const scaledBox = new THREE.Box3().setFromObject(model);
        model.position.y = -scaledBox.min.y;
        model.position.x = 0;
        model.position.z = 0;

        // Enable shadows
        model.traverse((child: any) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });

        this.humanGroup.add(model);
        this.humanModelLoaded = true;

        // If the model has animations (walk, idle, etc.), set up mixer
        if (gltf.animations && gltf.animations.length > 0) {
          this.humanMixer = new THREE.AnimationMixer(model);
          // Try to find a walk/run animation, otherwise use first one
          let walkClip = gltf.animations.find(
            (a: THREE.AnimationClip) => /walk|run|locomotion/i.test(a.name)
          );
          if (!walkClip) {
            walkClip = gltf.animations[0];
          }
          this.walkAction = this.humanMixer.clipAction(walkClip);
          this.walkAction.setLoop(THREE.LoopRepeat, Infinity);
          // Don't auto-play — we'll control it from the timeline
          this.walkAction.paused = true;
          this.walkAction.play();
        }

        console.log('✅ Worker GLB model loaded successfully!');
        if (gltf.animations.length > 0) {
          console.log(`   Animations found: ${gltf.animations.map((a: THREE.AnimationClip) => a.name).join(', ')}`);
        }
      },
      undefined,
      () => {
        // FAILED — use fallback basic shape human
        console.log('ℹ️ Worker.glb not found, using basic shape human.');
        console.log('   To use a 3D model, download from https://poly.pizza/m/Yg2bQZO6Hj');
        console.log('   and save as src/assets/models/Worker.glb');
        this.createFallbackHuman();
      }
    );
  }

  createFallbackHuman() {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffcc99, roughness: 0.7 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0x2196F3, roughness: 0.6 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x333355, roughness: 0.7 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xffff00, roughness: 0.3, metalness: 0.3 });

    // Legs
    const legGeo = new THREE.CylinderGeometry(0.3, 0.3, 2.5, 8);
    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.position.set(0, 1.25, -0.4);
    this.humanGroup.add(leftLeg);
    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.position.set(0, 1.25, 0.4);
    this.humanGroup.add(rightLeg);

    // Shoes
    const shoeGeo = new THREE.BoxGeometry(0.7, 0.3, 0.5);
    const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
    leftShoe.position.set(0.1, 0.15, -0.4);
    this.humanGroup.add(leftShoe);
    const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
    rightShoe.position.set(0.1, 0.15, 0.4);
    this.humanGroup.add(rightShoe);

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(1, 2.2, 1.2), shirtMat);
    torso.position.set(0, 3.6, 0);
    this.humanGroup.add(torso);

    // Arms
    const armGeo = new THREE.CylinderGeometry(0.2, 0.2, 2, 8);
    const leftArm = new THREE.Mesh(armGeo, shirtMat);
    leftArm.position.set(0, 3.2, -1);
    this.humanGroup.add(leftArm);
    const rightArm = new THREE.Mesh(armGeo, shirtMat);
    rightArm.position.set(0, 3.2, 1);
    this.humanGroup.add(rightArm);

    // Hands
    const handGeo = new THREE.SphereGeometry(0.2, 8, 8);
    const leftHand = new THREE.Mesh(handGeo, skinMat);
    leftHand.position.set(0, 2.1, -1);
    this.humanGroup.add(leftHand);
    const rightHand = new THREE.Mesh(handGeo, skinMat);
    rightHand.position.set(0, 2.1, 1);
    this.humanGroup.add(rightHand);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.4, 8), skinMat);
    neck.position.set(0, 4.9, 0);
    this.humanGroup.add(neck);

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 12), skinMat);
    head.position.set(0, 5.5, 0);
    this.humanGroup.add(head);

    // Safety helmet
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), helmetMat);
    helmet.position.set(0, 5.65, 0);
    this.humanGroup.add(helmet);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.08, 16), helmetMat);
    brim.position.set(0, 5.55, 0);
    this.humanGroup.add(brim);

    // Eyes
    const eyeGeo = new THREE.SphereGeometry(0.06, 6, 6);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x222222 });
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(0.45, 5.55, -0.18);
    this.humanGroup.add(leftEye);
    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.45, 5.55, 0.18);
    this.humanGroup.add(rightEye);
  }

  loadBoxes() {
    this.boxesData.sort((a, b) => b.route - a.route);
    this.timeline = gsap.timeline({
      paused: true,
      onUpdate: () => {
        this.progress = Math.round(this.timeline.progress() * 100);
      }
    });

    const truckRearX = this.truckLength / 2;
    const humanStopX = truckRearX + 3;  // stop right near the rear doors

    // ===== PHASE 1: 🚶 Human walks to truck =====
    this.timeline.to(this.humanGroup.position, {
      x: humanStopX, duration: 1.5, ease: 'power1.inOut',
      onStart: () => this.startWalkAnim(),
      onComplete: () => this.stopWalkAnim()
    }, 0);
    // Bobbing animation while walking (simulate footsteps for fallback human)
    this.timeline.to(this.humanGroup.position, {
      y: 0.3, duration: 0.15, yoyo: true, repeat: 9, ease: 'sine.inOut'
    }, 0);

    // ===== PHASE 2: 🚪 Human opens doors =====
    // Small pause as human reaches the truck
    this.timeline.to({}, { duration: 0.3 });
    // Human raises arm (rotate body slightly to simulate reaching for handle)
    this.timeline.to(this.humanGroup.rotation, {
      z: 0.1, duration: 0.3, ease: 'power1.inOut'
    });
    // Open both doors
    if (this.leftDoor && this.rightDoor) {
      this.timeline.to(this.leftDoor.rotation, { y: -Math.PI / 2, duration: 0.6, ease: 'power2.inOut' });
      this.timeline.to(this.rightDoor.rotation, { y: Math.PI / 2, duration: 0.6, ease: 'power2.inOut' }, '<');
    }
    // Human straightens back up
    this.timeline.to(this.humanGroup.rotation, {
      z: 0, duration: 0.2, ease: 'power1.inOut'
    });
    // Human moves to stand at the handle-edge of the open door (outer tip)
    // When door swings open 90°, the handle end extends outward along +X
    this.timeline.to(this.humanGroup.position, {
      x: truckRearX + this.truckWidth / 2 + 2,  // at the tip of the open door
      z: this.truckWidth / 2 + 1,                // beside the open door edge
      duration: 0.5, ease: 'power1.inOut'
    });
    // Turn to face the truck (look toward the truck rear doors)
    this.timeline.to(this.humanGroup.rotation, {
      y: Math.PI, duration: 0.3, ease: 'power1.inOut'
    }, '<');
    // Small pause before loading begins
    this.timeline.to({}, { duration: 0.2 });

    let cursorX = -this.truckLength / 2;
    let cursorY = 0.5;
    let cursorZ = -this.truckWidth / 2;
    let rowHeight = 0;
    let layerDepth = 0;
    const gap = 0.2;
    this.usedVolume = 0;
    this.maxFilledY = 0;
    this.maxFilledX = -this.truckLength / 2;
    this.maxFilledZ = -this.truckWidth / 2;
    this.boxDataMap.clear();
    this.originalColors.clear();
    let boxIndex = 0;
    this.boxesData.forEach((boxData) => {
      const { width, height, depth, quantity, route } = boxData;
      const routeInfo = this.routes.find(r => r.id === route);
      const color = routeInfo?.color || 0xffffff;
      for (let q = 0; q < quantity; q++) {
        if (cursorX + width > this.truckLength / 2) {
          cursorX = -this.truckLength / 2;
          cursorZ += layerDepth + gap;
          layerDepth = 0;
        }
        if (cursorZ + depth > this.truckWidth / 2) {
          cursorZ = -this.truckWidth / 2;
          cursorY += rowHeight + gap;
          rowHeight = 0;
        }
        if (cursorY + height > this.truckHeight + 1) {
          return;
        }
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(width, height, depth),
          new THREE.MeshStandardMaterial({ color })
        );
        box.position.set(100, 50, 0);
        this.scene.add(box);
        this.boxes.push(box);
        this.boxDataMap.set(box, {
          width, height, depth, route,
          routeName: routeInfo?.name || 'Unknown',
          index: boxIndex++
        });
        this.originalColors.set(box, color);
        const targetX = cursorX + width / 2;
        const targetY = cursorY + height / 2;
        const targetZ = cursorZ + depth / 2;
        this.timeline.to(box.position, {
          x: targetX,
          y: targetY,
          z: targetZ,
          duration: 0.4
        }, "+=0.05");
        cursorX += width + gap;
        rowHeight = Math.max(rowHeight, height);
        layerDepth = Math.max(layerDepth, depth);
        this.maxFilledY = Math.max(this.maxFilledY, cursorY + height);
        this.maxFilledX = Math.max(this.maxFilledX, cursorX);
        this.maxFilledZ = Math.max(this.maxFilledZ, cursorZ + depth);
        this.usedVolume += width * height * depth;
      }
    });
    this.utilization = Math.round((this.usedVolume / this.totalVolume) * 100);

    // ===== PHASE 4: 🚶 Human walks back to close doors =====
    this.timeline.to({}, { duration: 0.3 }); // pause after loading
    // Turn to face toward door (face -Z direction to walk back)
    this.timeline.to(this.humanGroup.rotation, {
      y: 0, duration: 0.3, ease: 'power1.inOut'
    });
    // Human walks back to door from the side
    this.timeline.to(this.humanGroup.position, {
      z: 0, duration: 0.5, ease: 'power1.inOut',
      onStart: () => this.startWalkAnim(),
      onComplete: () => this.stopWalkAnim()
    });
    // Bobbing while walking back
    this.timeline.to(this.humanGroup.position, {
      y: 0.3, duration: 0.15, yoyo: true, repeat: 3, ease: 'sine.inOut'
    }, '<');
    // Turn to face the truck doors (face -X toward the truck)
    this.timeline.to(this.humanGroup.rotation, {
      y: -Math.PI / 2, duration: 0.3, ease: 'power1.inOut'
    });

    // ===== PHASE 5: 🚪 Human closes doors =====
    this.timeline.to(this.humanGroup.rotation, {
      z: 0.1, duration: 0.2, ease: 'power1.inOut'
    });
    if (this.leftDoor && this.rightDoor) {
      this.timeline.to(this.leftDoor.rotation, { y: 0, duration: 0.6, ease: 'power2.inOut' });
      this.timeline.to(this.rightDoor.rotation, { y: 0, duration: 0.6, ease: 'power2.inOut' }, '<');
    }
    this.timeline.to(this.humanGroup.rotation, {
      z: 0, duration: 0.2, ease: 'power1.inOut'
    });

    // ===== PHASE 6: 🚶 Human walks away =====
    this.timeline.to({}, { duration: 0.2 });
    // Turn around (face away from truck)
    this.timeline.to(this.humanGroup.rotation, {
      y: Math.PI / 2, duration: 0.3, ease: 'power1.inOut'
    });
    // Walk away
    this.timeline.to(this.humanGroup.position, {
      x: 55, duration: 1.5, ease: 'power1.inOut',
      onStart: () => this.startWalkAnim(),
      onComplete: () => this.stopWalkAnim()
    });
    // Bobbing while walking away (fallback human only)
    this.timeline.to(this.humanGroup.position, {
      y: 0.3, duration: 0.15, yoyo: true, repeat: 9, ease: 'sine.inOut'
    }, '<');
    // Turn back to face truck (reset rotation for next play)
    this.timeline.to(this.humanGroup.rotation, {
      y: -Math.PI / 2, duration: 0.01
    });

    this.timeline.timeScale(this.speedMultiplier);
    this.createEmptySpace();
  }
  createEmptySpace() {
    // Remove previous empty space meshes
    this.emptySpaceMeshes.forEach(m => this.scene.remove(m));
    this.emptySpaceMeshes = [];

    const L = this.truckLength;
    const W = this.truckWidth;
    const H = this.truckHeight;
    const floorY = 0.5;

    // Calculate filled region bounds (snapped to box grid)
    const boxSize = 3;
    const gap = 0.2;
    const step = boxSize + gap;
    const filledLayers = Math.ceil((this.maxFilledY - floorY) / step);
    const filledHeight = filledLayers * step;
    const topOfFilled = floorY + filledHeight;

    // Empty space material - semi-transparent orange with visible edges
    const emptyMat = new THREE.MeshStandardMaterial({
      color: 0xff9800,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    const edgeMat = new THREE.LineBasicMaterial({ color: 0xff6600, linewidth: 2 });

    const addEmptyZone = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      if (w <= 0.1 || h <= 0.1 || d <= 0.1) return;

      // Transparent fill box
      const geo = new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(geo, emptyMat);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.emptySpaceMeshes.push(mesh);

      // Wireframe edges for visibility
      const edgesGeo = new THREE.EdgesGeometry(geo);
      const wireframe = new THREE.LineSegments(edgesGeo, edgeMat);
      wireframe.position.set(x, y, z);
      this.scene.add(wireframe);
      this.emptySpaceMeshes.push(wireframe);

      // Dashed cross-lines on the front face for hatching effect
      const dashMat = new THREE.LineDashedMaterial({
        color: 0xff6600, dashSize: 1.5, gapSize: 1, linewidth: 1
      });
      // Diagonal line 1
      const pts1 = [
        new THREE.Vector3(x - w / 2, y - h / 2, z + d / 2),
        new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2)
      ];
      const lineGeo1 = new THREE.BufferGeometry().setFromPoints(pts1);
      const line1 = new THREE.Line(lineGeo1, dashMat);
      line1.computeLineDistances();
      this.scene.add(line1);
      this.emptySpaceMeshes.push(line1);

      // Diagonal line 2
      const pts2 = [
        new THREE.Vector3(x + w / 2, y - h / 2, z + d / 2),
        new THREE.Vector3(x - w / 2, y + h / 2, z + d / 2)
      ];
      const lineGeo2 = new THREE.BufferGeometry().setFromPoints(pts2);
      const line2 = new THREE.Line(lineGeo2, dashMat);
      line2.computeLineDistances();
      this.scene.add(line2);
      this.emptySpaceMeshes.push(line2);
    };

    // ZONE 1: Empty space ABOVE the filled boxes (full truck width & length)
    const aboveH = H - (topOfFilled - floorY);
    if (aboveH > 0.5) {
      addEmptyZone(
        L - 1, aboveH, W - 1,
        0, topOfFilled + aboveH / 2, 0
      );
    }

    // ZONE 2: Empty space to the RIGHT of the last filled column in the current layer
    // (the unfilled X region at the filled height)
    const filledX = Math.min(this.maxFilledX, L / 2);
    const remainingX = L / 2 - filledX;
    if (remainingX > 1 && filledHeight > 0) {
      addEmptyZone(
        remainingX, filledHeight, W - 1,
        filledX + remainingX / 2, floorY + filledHeight / 2, 0
      );
    }

    // ZONE 3: Empty space behind the last filled row (Z direction) at filled height
    const filledZ = Math.min(this.maxFilledZ, W / 2);
    const remainingZ = W / 2 - filledZ;
    if (remainingZ > 1 && filledHeight > 0) {
      const usedXWidth = filledX - (-L / 2);
      if (usedXWidth > 1) {
        addEmptyZone(
          usedXWidth, filledHeight, remainingZ,
          -L / 2 + usedXWidth / 2, floorY + filledHeight / 2, filledZ + remainingZ / 2
        );
      }
    }

    this.emptyVolume = this.totalVolume - this.usedVolume;

    // Set visibility based on toggle
    this.emptySpaceMeshes.forEach(m => m.visible = this.showEmptySpace);
  }

  toggleEmptySpace() {
    this.showEmptySpace = !this.showEmptySpace;
    this.emptySpaceMeshes.forEach(m => m.visible = this.showEmptySpace);
  }
  play() {
    this.setWallOpacity(true);  // auto X-ray on play
    this.timeline.play();
  }
  pause() {
    this.timeline.pause();
  }
  resume() {
    this.setWallOpacity(true);  // auto X-ray on resume
    this.timeline.resume();
  }
  reverse() {
    this.setWallOpacity(true);
    this.timeline.reverse();
  }

  toggleXray() {
    this.xrayMode = !this.xrayMode;
    this.setWallOpacity(this.xrayMode);
  }

  setWallOpacity(xray: boolean) {
    this.xrayMode = xray;
    if (this.trailerWallMat) {
      this.trailerWallMat.opacity = xray ? 0.15 : 0.88;
      this.trailerWallMat.depthWrite = !xray;
      this.trailerWallMat.needsUpdate = true;
    }
  }

  startWalkAnim() {
    if (this.walkAction) {
      this.walkAction.paused = false;
      this.walkAction.setEffectiveTimeScale(1);
      this.walkAction.setEffectiveWeight(1);
    }
  }

  stopWalkAnim() {
    if (this.walkAction) {
      this.walkAction.paused = true;
    }
  }

  reset() {
    this.timeline.kill();
    this.boxes.forEach(box => this.scene.remove(box));
    this.boxes = [];
    this.emptySpaceMeshes.forEach(m => this.scene.remove(m));
    this.emptySpaceMeshes = [];
    this.usedVolume = 0;
    this.emptyVolume = 0;
    this.utilization = 0;
    this.progress = 0;
    this.maxFilledY = 0;
    this.maxFilledX = -this.truckLength / 2;
    this.maxFilledZ = -this.truckWidth / 2;
    // Reset doors to closed position
    if (this.leftDoor) this.leftDoor.rotation.y = 0;
    if (this.rightDoor) this.rightDoor.rotation.y = 0;
    this.doorsOpen = false;
    // Reset human position
    if (this.humanGroup) {
      this.humanGroup.position.set(55, 0, 0);
      this.humanGroup.rotation.set(0, -Math.PI / 2, 0);
    }
    // Stop walk animation
    this.stopWalkAnim();
    this.loadBoxes();
  }
  onSpeedChange() {
    if (this.timeline) {
      this.timeline.timeScale(this.speedMultiplier);
    }
  }
  onMouseMove(event: MouseEvent) {
    const rect = this.container.nativeElement.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.tooltipX = event.clientX - rect.left + 15;
    this.tooltipY = event.clientY - rect.top - 10;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const intersects = this.raycaster.intersectObjects(this.boxes);

    // Reset previous hover
    if (this.hoveredBox && this.hoveredBox !== this.selectedBox) {
      const origColor = this.originalColors.get(this.hoveredBox);
      if (origColor !== undefined) {
        (this.hoveredBox.material as THREE.MeshStandardMaterial).emissive.setHex(0x000000);
        (this.hoveredBox.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
      }
    }

    if (intersects.length > 0) {
      const mesh = intersects[0].object as THREE.Mesh;
      if (this.boxDataMap.has(mesh)) {
        this.hoveredBox = mesh;
        this.hoveredBoxData = this.boxDataMap.get(mesh) || null;
        if (mesh !== this.selectedBox) {
          (mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0xffff00);
          (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.3;
        }
      }
    } else {
      this.hoveredBox = null;
      this.hoveredBoxData = null;
    }
  }

  onClick(event: MouseEvent) {
    const rect = this.container.nativeElement.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const intersects = this.raycaster.intersectObjects(this.boxes);

    // Reset previous selection
    if (this.selectedBox) {
      (this.selectedBox.material as THREE.MeshStandardMaterial).emissive.setHex(0x000000);
      (this.selectedBox.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
    }

    if (intersects.length > 0) {
      const mesh = intersects[0].object as THREE.Mesh;
      if (this.boxDataMap.has(mesh)) {
        this.selectedBox = mesh;
        this.selectedBoxData = this.boxDataMap.get(mesh) || null;
        (mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0xff8800);
        (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5;
      }
    } else {
      this.selectedBox = null;
      this.selectedBoxData = null;
    }
  }

  animate = () => {
    requestAnimationFrame(this.animate);
    // Update GLB model animations if loaded
    if (this.humanMixer) {
      const delta = this.humanClock.getDelta();
      this.humanMixer.update(delta);
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}
