/**
 * TimeCraft — 8000ms Two-Tone Skeleton Mechanical Watch 3D Cinematic Intro
 *
 * Aesthetic:
 *   Two-tone (brushed stainless steel + warm champagne/rose gold) skeleton
 *   mechanical watch hovering above a dark glossy obsidian pedestal inside a
 *   #0D0F12 studio with a soft overhead spotlight cone.
 *
 * Strict 8000ms Timeline:
 *   0–1000ms    : Darkness — obsidian studio, overhead spotlight cone & pedestal silhouette
 *   1000–4500ms : Parts Joining & Reveal — internal calibre, skeleton bridges, chapter ring,
 *                 hands, bezel, sapphire crystal, crown & two-tone bracelet glide together
 *   4500–6000ms : Working Mechanism & Macro Focus — close-up on oscillating balance wheel,
 *                 meshing gear train, escapement & sweeping hands
 *   6000–8000ms : Hero & Brand Reveal — framed above glossy pedestal with TIMECRAFT,
 *                 TIMELESS CRAFT. ENDLESS ELEGANCE., & EXPLORE COLLECTION CTA; exits at 8000ms
 *
 * Guardrails:
 *   - Strictly 8000ms total duration; does not restart on re-renders
 *   - Respects prefers-reduced-motion
 *   - Graceful non-WebGL fallback
 *   - Zero impact on backend, auth, cart, checkout, payment, or storefront logic
 */
(function () {
    const INTRO_SEEN_KEY = 'tc_cinematic_intro_seen_v4';
    const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js';
    const TOTAL_DURATION_MS = 8000;

    let activeDismissFn = null;
    let hasBootedOnce = false;

    function prefersReducedMotion() {
        return Boolean(
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
        );
    }

    function loadThreeScript() {
        if (window.THREE) return Promise.resolve(window.THREE);
        return new Promise((resolve, reject) => {
            const existing = document.querySelector('script[data-tc-three="1"]');
            if (existing) {
                existing.addEventListener('load', () => resolve(window.THREE));
                existing.addEventListener('error', reject);
                return;
            }
            const s = document.createElement('script');
            s.src = THREE_CDN;
            s.async = true;
            s.dataset.tcThree = '1';
            s.onload = () => (window.THREE ? resolve(window.THREE) : reject(new Error('THREE unavailable')));
            s.onerror = reject;
            document.head.appendChild(s);
        });
    }

    function clamp01(v) {
        return Math.max(0, Math.min(1, v));
    }

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function easeOutCubic(t) {
        const x = clamp01(t);
        return 1 - Math.pow(1 - x, 3);
    }

    function easeInOutCubic(t) {
        const x = clamp01(t);
        return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    }

    function easeOutQuart(t) {
        const x = clamp01(t);
        return 1 - Math.pow(1 - x, 4);
    }

    function subProgress(elapsedMs, startMs, endMs) {
        return clamp01((elapsedMs - startMs) / Math.max(1, endMs - startMs));
    }

    /**
     * Studio PMREM environment map with overhead softbox, warm champagne rim strip,
     * and crisp cool steel specular reflections.
     */
    function createStudioEnvMap(THREE, renderer) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();

        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x090b0f);

        const addPanel = (color, intensity, w, h, pos, lookAt) => {
            const mat = new THREE.MeshBasicMaterial({
                color: new THREE.Color(color).multiplyScalar(intensity)
            });
            const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
            mesh.position.set(pos[0], pos[1], pos[2]);
            mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
            envScene.add(mesh);
        };

        // Overhead studio softbox
        addPanel(0xfff5e4, 2.3, 14, 7, [0, 10, 3], [0, 0, 0]);
        // Warm champagne-gold key strip
        addPanel(0xe6c387, 1.9, 9, 13, [9.5, 4.5, 6.5], [0, 0, 0]);
        // Cool stainless-steel rim strip
        addPanel(0xdce6f5, 1.85, 8, 12, [-9.5, 3.5, 5.5], [0, 0, 0]);
        // Subtle back rim halo
        addPanel(0xc8a464, 1.15, 12, 4, [0, 6.5, -9], [0, 0, 0]);
        // Dark pedestal floor bounce
        addPanel(0x1f1c18, 0.7, 14, 14, [0, -9, 1], [0, 0, 0]);

        const rt = pmrem.fromScene(envScene, 0.035);
        pmrem.dispose();
        return rt.texture;
    }

    /**
     * Brushed stainless steel & satin metal micro-grain texture
     */
    function createBrushedMetalTexture(THREE, baseHex, streakAlpha) {
        const size = 256;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        ctx.fillStyle = baseHex || '#c8cdd4';
        ctx.fillRect(0, 0, size, size);

        for (let y = 0; y < size; y++) {
            const shade = Math.random() > 0.5 ? 255 : 155;
            ctx.fillStyle = `rgba(${shade},${shade},${shade},${(Math.random() * (streakAlpha || 0.08)).toFixed(3)})`;
            ctx.fillRect(0, y, size, 1);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(2, 2);
        return tex;
    }

    /**
     * Côtes de Genève striped finish for dark rhodium skeleton bridges
     */
    function createGenevaStripesTexture(THREE) {
        const size = 512;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#252930';
        ctx.fillRect(0, 0, size, size);

        const stripeW = 32;
        for (let x = 0; x < size; x += stripeW) {
            const g = ctx.createLinearGradient(x, 0, x + stripeW, 0);
            g.addColorStop(0, '#1c1f25');
            g.addColorStop(0.28, '#363c46');
            g.addColorStop(0.55, '#2b3038');
            g.addColorStop(0.88, '#3d434e');
            g.addColorStop(1, '#1b1e24');
            ctx.fillStyle = g;
            ctx.fillRect(x, 0, stripeW, size);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
    }

    /**
     * Open skeleton peripheral chapter ring texture (transparent center!)
     */
    function createChapterRingTexture(THREE) {
        const size = 1024;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        const cx = size / 2;
        const cy = size / 2;

        ctx.clearRect(0, 0, size, size);

        // Dark obsidian peripheral track ring
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, size * 0.495, 0, Math.PI * 2);
        ctx.arc(cx, cy, size * 0.395, 0, Math.PI * 2, true);
        const grad = ctx.createRadialGradient(cx, cy, size * 0.395, cx, cy, size * 0.495);
        grad.addColorStop(0, '#13161b');
        grad.addColorStop(0.6, '#0d0f13');
        grad.addColorStop(1, '#1a1d23');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();

        // Fine champagne-gold inner & outer railway rings
        ctx.strokeStyle = 'rgba(214, 178, 118, 0.72)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, size * 0.402, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(214, 178, 118, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, size * 0.482, 0, Math.PI * 2);
        ctx.stroke();

        // 60 precision minute ticks
        for (let i = 0; i < 60; i++) {
            const ang = (i / 60) * Math.PI * 2 - Math.PI / 2;
            const isHour = i % 5 === 0;
            const r1 = size * (isHour ? 0.432 : 0.452);
            const r2 = size * 0.476;
            ctx.strokeStyle = isHour ? '#E4C38B' : 'rgba(216, 188, 138, 0.58)';
            ctx.lineWidth = isHour ? 3.2 : 1.5;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
            ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
            ctx.stroke();
        }

        // Crisp TIMECRAFT wordmark curved / subtly seated at 12 o'clock on the outer rehaut
        ctx.fillStyle = '#E8CE9B';
        ctx.font = '600 24px "Cormorant Garamond", Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('TIMECRAFT', cx, cy - size * 0.442);

        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        return tex;
    }

    /**
     * Soft radial reflection pool on the dark glossy pedestal top
     */
    function createPedestalPoolTexture(THREE) {
        const size = 512;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        const cx = size / 2;
        const g = ctx.createRadialGradient(cx, cx, 8, cx, cx, cx);
        g.addColorStop(0, 'rgba(216, 178, 114, 0.34)');
        g.addColorStop(0.32, 'rgba(180, 152, 108, 0.14)');
        g.addColorStop(0.68, 'rgba(40, 44, 54, 0.06)');
        g.addColorStop(1, 'rgba(13, 15, 18, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
    }

    /**
     * Fine horological spoked gear with realistic micro-addendum teeth
     */
    function createPrecisionGear(THREE, opts) {
        const {
            radius,
            teeth = 36,
            thickness = 0.022,
            spokes = 5,
            hubRadius = radius * 0.22,
            rimWidth = radius * 0.14,
            material,
            hubMaterial
        } = opts;

        const group = new THREE.Group();
        const addendum = radius * 0.044;
        const dedendum = radius * 0.034;
        const rOuter = radius + addendum;
        const rRoot = radius - dedendum;
        const step = (Math.PI * 2) / teeth;

        const shape = new THREE.Shape();
        for (let i = 0; i < teeth; i++) {
            const a0 = i * step;
            const a1 = a0 + step * 0.18;
            const a2 = a0 + step * 0.34;
            const a3 = a0 + step * 0.62;
            const a4 = a0 + step * 0.78;
            if (i === 0) shape.moveTo(Math.cos(a0) * rRoot, Math.sin(a0) * rRoot);
            else shape.lineTo(Math.cos(a0) * rRoot, Math.sin(a0) * rRoot);
            shape.lineTo(Math.cos(a1) * rRoot, Math.sin(a1) * rRoot);
            shape.lineTo(Math.cos(a2) * rOuter, Math.sin(a2) * rOuter);
            shape.lineTo(Math.cos(a3) * rOuter, Math.sin(a3) * rOuter);
            shape.lineTo(Math.cos(a4) * rRoot, Math.sin(a4) * rRoot);
        }
        shape.closePath();

        // Cutouts between spokes
        const innerR = Math.max(hubRadius * 1.18, rRoot - rimWidth);
        if (spokes > 0 && innerR > hubRadius * 1.15) {
            const sectorStep = (Math.PI * 2) / spokes;
            const spokeHalfAng = 0.11;
            for (let s = 0; s < spokes; s++) {
                const startA = s * sectorStep + spokeHalfAng;
                const endA = (s + 1) * sectorStep - spokeHalfAng;
                if (endA <= startA + 0.06) continue;
                const hole = new THREE.Path();
                const segs = 10;
                for (let k = 0; k <= segs; k++) {
                    const a = lerp(startA, endA, k / segs);
                    const x = Math.cos(a) * innerR;
                    const y = Math.sin(a) * innerR;
                    if (k === 0) hole.moveTo(x, y);
                    else hole.lineTo(x, y);
                }
                for (let k = segs; k >= 0; k--) {
                    const a = lerp(startA, endA, k / segs);
                    hole.lineTo(Math.cos(a) * (hubRadius * 1.08), Math.sin(a) * (hubRadius * 1.08));
                }
                hole.closePath();
                shape.holes.push(hole);
            }
        }

        const geo = new THREE.ExtrudeGeometry(shape, {
            depth: thickness,
            bevelEnabled: true,
            bevelThickness: 0.003,
            bevelSize: 0.0025,
            bevelSegments: 2,
            curveSegments: 12
        });
        geo.translate(0, 0, -thickness / 2);
        const gearMesh = new THREE.Mesh(geo, material);
        group.add(gearMesh);

        const pinion = new THREE.Mesh(
            new THREE.CylinderGeometry(hubRadius * 0.42, hubRadius * 0.42, thickness * 1.85, 16),
            hubMaterial || material
        );
        pinion.rotation.x = Math.PI / 2;
        group.add(pinion);

        return group;
    }

    /**
     * Ultra-fine Archimedean spiral for hairspring / mainspring
     */
    function createFineSpiral(THREE, innerR, outerR, turns, tubeR, material) {
        const pts = [];
        const total = Math.floor(turns * 42);
        for (let i = 0; i <= total; i++) {
            const t = i / total;
            const ang = t * turns * Math.PI * 2;
            const r = lerp(innerR, outerR, t);
            pts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, 0));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const geo = new THREE.TubeGeometry(curve, total, tubeR, 6, false);
        return new THREE.Mesh(geo, material);
    }

    /**
     * Sculpted tapered watch lug curving ergonomically downward
     */
    function createSculptedLug(THREE, xSign, ySign, mat) {
        const shape = new THREE.Shape();
        shape.moveTo(-0.085, 0);
        shape.lineTo(0.085, 0);
        shape.lineTo(0.056, 0.42);
        shape.lineTo(-0.056, 0.42);
        shape.closePath();

        const geo = new THREE.ExtrudeGeometry(shape, {
            depth: 0.18,
            bevelEnabled: true,
            bevelThickness: 0.018,
            bevelSize: 0.014,
            bevelSegments: 3
        });
        geo.translate(0, 0, -0.09);

        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const y = pos.getY(i);
            const z = pos.getZ(i);
            const bend = Math.pow(clamp01(y / 0.42), 1.8) * 0.16;
            pos.setZ(i, z - bend);
        }
        geo.computeVertexNormals();

        const mesh = new THREE.Mesh(geo, mat);
        if (ySign < 0) {
            mesh.rotation.z = Math.PI;
            mesh.position.set(xSign * 0.56, -1.03, -0.02);
        } else {
            mesh.position.set(xSign * 0.56, 1.03, -0.02);
        }
        mesh.rotation.y = xSign * -0.05;
        return mesh;
    }

    /**
     * Two-tone steel & champagne/rose-gold integrated bracelet link row
     */
    function createTwoToneLinkRow(THREE, width, height, depth, steelMat, goldMat) {
        const row = new THREE.Group();
        const outerW = width * 0.31;
        const centerW = width * 0.34;
        const gap = width * 0.02;

        const outerGeo = new THREE.BoxGeometry(outerW, height, depth);
        const centerGeo = new THREE.BoxGeometry(centerW, height * 0.94, depth * 1.08);

        const leftLink = new THREE.Mesh(outerGeo, steelMat);
        leftLink.position.x = -(centerW / 2 + gap + outerW / 2);
        row.add(leftLink);

        const rightLink = new THREE.Mesh(outerGeo, steelMat);
        rightLink.position.x = (centerW / 2 + gap + outerW / 2);
        row.add(rightLink);

        const centerLink = new THREE.Mesh(centerGeo, goldMat);
        row.add(centerLink);

        return row;
    }

    /**
     * Build the complete two-tone skeleton mechanical watch + glossy obsidian pedestal
     */
    function buildSkeletonShowcase(THREE) {
        const root = new THREE.Group();
        const watchAssembly = new THREE.Group();
        watchAssembly.position.set(0, 0.32, 0);
        root.add(watchAssembly);

        // --- PBR Materials ---
        const brushedSteelTex = createBrushedMetalTexture(THREE, '#c9ced5', 0.09);
        const brushedGoldTex = createBrushedMetalTexture(THREE, '#d4af74', 0.07);
        const genevaTex = createGenevaStripesTexture(THREE);

        const brushedSteel = new THREE.MeshPhysicalMaterial({
            color: 0xd0d5dc,
            map: brushedSteelTex,
            metalness: 0.94,
            roughness: 0.25,
            clearcoat: 0.15,
            clearcoatRoughness: 0.22
        });

        const polishedSteel = new THREE.MeshPhysicalMaterial({
            color: 0xe7ebf0,
            metalness: 0.97,
            roughness: 0.1,
            clearcoat: 0.35,
            clearcoatRoughness: 0.08
        });

        const champagneGold = new THREE.MeshPhysicalMaterial({
            color: 0xd9b378,
            metalness: 0.95,
            roughness: 0.16,
            clearcoat: 0.28,
            clearcoatRoughness: 0.12
        });

        const roseGoldSatin = new THREE.MeshPhysicalMaterial({
            color: 0xc99c63,
            map: brushedGoldTex,
            metalness: 0.93,
            roughness: 0.26,
            clearcoat: 0.18
        });

        const skeletonBridgeMat = new THREE.MeshPhysicalMaterial({
            color: 0x3b4049,
            map: genevaTex,
            metalness: 0.88,
            roughness: 0.28,
            clearcoat: 0.12
        });

        const darkRhodiumPlate = new THREE.MeshStandardMaterial({
            color: 0x1a1d23,
            metalness: 0.84,
            roughness: 0.36
        });

        const gearGoldMat = new THREE.MeshPhysicalMaterial({
            color: 0xd2a864,
            metalness: 0.94,
            roughness: 0.2
        });

        const gearSteelMat = new THREE.MeshPhysicalMaterial({
            color: 0xc6ccd4,
            metalness: 0.95,
            roughness: 0.18
        });

        const hairspringMat = new THREE.MeshStandardMaterial({
            color: 0x7b98c4,
            metalness: 0.92,
            roughness: 0.18
        });

        const bluedScrewMat = new THREE.MeshPhysicalMaterial({
            color: 0x26446b,
            metalness: 0.92,
            roughness: 0.16
        });

        const mutedRubyMat = new THREE.MeshPhysicalMaterial({
            color: 0x72192d,
            metalness: 0.1,
            roughness: 0.12,
            clearcoat: 0.9
        });

        const sapphireMat = new THREE.MeshPhysicalMaterial({
            color: 0xf6f9ff,
            metalness: 0.02,
            roughness: 0.03,
            transmission: 0.91,
            transparent: true,
            opacity: 0.34,
            ior: 1.77,
            thickness: 0.18,
            clearcoat: 1.0,
            clearcoatRoughness: 0.03
        });

        // =====================================================================
        // 1. DARK GLOSSY PEDESTAL & VOLUMETRIC OVERHEAD SPOTLIGHT CONE
        // =====================================================================
        const pedestalGroup = new THREE.Group();
        pedestalGroup.position.set(0, -2.05, 0);

        const pedestalMat = new THREE.MeshPhysicalMaterial({
            color: 0x0c0e12,
            metalness: 0.32,
            roughness: 0.09,
            clearcoat: 1.0,
            clearcoatRoughness: 0.06
        });

        const pedestalTop = new THREE.Mesh(
            new THREE.CylinderGeometry(1.75, 1.88, 0.32, 72),
            pedestalMat
        );
        pedestalGroup.add(pedestalTop);

        const pedestalBase = new THREE.Mesh(
            new THREE.CylinderGeometry(1.94, 2.15, 0.56, 72),
            new THREE.MeshStandardMaterial({ color: 0x080a0d, metalness: 0.25, roughness: 0.22 })
        );
        pedestalBase.position.y = -0.44;
        pedestalGroup.add(pedestalBase);

        // Champagne-gold hairline inlay ring on pedestal edge
        const pedestalTrim = new THREE.Mesh(
            new THREE.TorusGeometry(1.755, 0.011, 14, 96),
            champagneGold
        );
        pedestalTrim.rotation.x = Math.PI / 2;
        pedestalTrim.position.y = 0.16;
        pedestalGroup.add(pedestalTrim);

        // Soft glossy reflection pool on top of the pedestal
        const poolMat = new THREE.MeshBasicMaterial({
            map: createPedestalPoolTexture(THREE),
            transparent: true,
            opacity: 0.85,
            depthWrite: false
        });
        const poolDisc = new THREE.Mesh(new THREE.CircleGeometry(1.7, 64), poolMat);
        poolDisc.rotation.x = -Math.PI / 2;
        poolDisc.position.y = 0.165;
        pedestalGroup.add(poolDisc);

        root.add(pedestalGroup);

        // Volumetric soft overhead spotlight cone
        const coneMat = new THREE.MeshBasicMaterial({
            color: 0xe6c88e,
            transparent: true,
            opacity: 0.0,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending
        });
        const spotlightCone = new THREE.Mesh(
            new THREE.CylinderGeometry(0.45, 2.85, 7.6, 48, 1, true),
            coneMat
        );
        spotlightCone.position.set(0, 1.55, -0.35);
        root.add(spotlightCone);

        // =====================================================================
        // 2. CASE CORE & SCULPTED STEEL LUGS
        // =====================================================================
        const caseCore = new THREE.Group();

        // Turned stainless steel mid-case profile
        const caseProfile = [
            new THREE.Vector2(1.06, -0.22),
            new THREE.Vector2(1.18, -0.18),
            new THREE.Vector2(1.24, -0.05),
            new THREE.Vector2(1.25, 0.05),
            new THREE.Vector2(1.21, 0.16),
            new THREE.Vector2(1.09, 0.18),
            new THREE.Vector2(1.04, 0.12),
            new THREE.Vector2(1.04, -0.18),
            new THREE.Vector2(1.06, -0.22)
        ];
        const caseGeo = new THREE.LatheGeometry(caseProfile, 84);
        caseGeo.rotateX(Math.PI / 2);
        caseCore.add(new THREE.Mesh(caseGeo, brushedSteel));

        // Polished steel caseback rim + exhibition sapphire glass
        const casebackRim = new THREE.Mesh(
            new THREE.TorusGeometry(1.02, 0.05, 16, 72),
            polishedSteel
        );
        casebackRim.position.z = -0.21;
        caseCore.add(casebackRim);

        const casebackGlass = new THREE.Mesh(
            new THREE.CircleGeometry(0.98, 64),
            sapphireMat
        );
        casebackGlass.position.z = -0.215;
        caseCore.add(casebackGlass);

        // Four curved sculpted lugs (brushed steel with polished champagne inner bevel)
        caseCore.add(createSculptedLug(THREE, -1, 1, brushedSteel));
        caseCore.add(createSculptedLug(THREE, 1, 1, brushedSteel));
        caseCore.add(createSculptedLug(THREE, -1, -1, brushedSteel));
        caseCore.add(createSculptedLug(THREE, 1, -1, brushedSteel));

        // Crown guards on right flank
        const guardGeo = new THREE.BoxGeometry(0.14, 0.11, 0.16);
        const topGuard = new THREE.Mesh(guardGeo, brushedSteel);
        topGuard.position.set(1.23, 0.19, 0.01);
        topGuard.rotation.z = -0.22;
        caseCore.add(topGuard);

        const botGuard = new THREE.Mesh(guardGeo, brushedSteel);
        botGuard.position.set(1.23, -0.19, 0.01);
        botGuard.rotation.z = 0.22;
        caseCore.add(botGuard);

        watchAssembly.add(caseCore);

        // =====================================================================
        // 3. OPENWORKED SKELETON MAINPLATE (BACK CHASSIS)
        // =====================================================================
        const movementBack = new THREE.Group();

        // Outer structural mainplate ring (open center for true skeleton visibility)
        const plateRing = new THREE.Mesh(
            new THREE.RingGeometry(0.84, 1.03, 72),
            darkRhodiumPlate
        );
        plateRing.position.z = -0.14;
        movementBack.add(plateRing);

        // Cross-strut skeleton beams behind gear train
        const strut1 = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.12, 0.032), darkRhodiumPlate);
        strut1.position.set(0, 0.02, -0.14);
        strut1.rotation.z = 0.42;
        movementBack.add(strut1);

        const strut2 = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.11, 0.032), darkRhodiumPlate);
        strut2.position.set(0, -0.04, -0.14);
        strut2.rotation.z = -0.58;
        movementBack.add(strut2);

        const centerSeat = new THREE.Mesh(
            new THREE.CylinderGeometry(0.24, 0.24, 0.04, 32),
            darkRhodiumPlate
        );
        centerSeat.rotation.x = Math.PI / 2;
        centerSeat.position.z = -0.135;
        movementBack.add(centerSeat);

        watchAssembly.add(movementBack);

        // =====================================================================
        // 4. VISIBLE WORKING MECHANICAL GEAR TRAIN & ESCAPEMENT
        // =====================================================================
        const gearTrainGroup = new THREE.Group();

        // Mainspring Barrel at (-0.34, +0.30) — openworked so coiled spring is visible
        const barrelGroup = new THREE.Group();
        barrelGroup.position.set(-0.34, 0.3, -0.05);
        const barrelGear = createPrecisionGear(THREE, {
            radius: 0.34,
            teeth: 46,
            thickness: 0.042,
            spokes: 6,
            hubRadius: 0.09,
            rimWidth: 0.055,
            material: gearGoldMat,
            hubMaterial: polishedSteel
        });
        barrelGroup.add(barrelGear);
        const mainspring = createFineSpiral(THREE, 0.075, 0.25, 4.2, 0.0065, gearSteelMat);
        mainspring.position.z = 0.008;
        barrelGroup.add(mainspring);
        gearTrainGroup.add(barrelGroup);

        // Center Wheel at (0, 0)
        const centerWheel = createPrecisionGear(THREE, {
            radius: 0.31,
            teeth: 44,
            thickness: 0.028,
            spokes: 5,
            hubRadius: 0.075,
            rimWidth: 0.046,
            material: gearGoldMat,
            hubMaterial: polishedSteel
        });
        centerWheel.position.set(0, 0, -0.02);
        gearTrainGroup.add(centerWheel);

        // Third Wheel at (+0.38, +0.26)
        const thirdWheel = createPrecisionGear(THREE, {
            radius: 0.23,
            teeth: 34,
            thickness: 0.026,
            spokes: 5,
            hubRadius: 0.058,
            rimWidth: 0.036,
            material: gearSteelMat,
            hubMaterial: champagneGold
        });
        thirdWheel.position.set(0.38, 0.26, -0.045);
        gearTrainGroup.add(thirdWheel);

        // Fourth Wheel at (+0.04, -0.43)
        const fourthWheel = createPrecisionGear(THREE, {
            radius: 0.22,
            teeth: 32,
            thickness: 0.025,
            spokes: 5,
            hubRadius: 0.052,
            rimWidth: 0.034,
            material: gearGoldMat,
            hubMaterial: polishedSteel
        });
        fourthWheel.position.set(0.04, -0.43, -0.03);
        gearTrainGroup.add(fourthWheel);

        // Escape Wheel at (+0.42, -0.22)
        const escapeWheel = createPrecisionGear(THREE, {
            radius: 0.16,
            teeth: 15,
            thickness: 0.022,
            spokes: 4,
            hubRadius: 0.042,
            rimWidth: 0.026,
            material: gearSteelMat,
            hubMaterial: champagneGold
        });
        escapeWheel.position.set(0.42, -0.22, -0.01);
        gearTrainGroup.add(escapeWheel);

        // Pallet Fork at (+0.23, -0.31)
        const palletFork = new THREE.Group();
        palletFork.position.set(0.23, -0.31, -0.005);
        const forkStem = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.022, 0.016), polishedSteel);
        palletFork.add(forkStem);
        const forkAnchor = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.11, 0.016), champagneGold);
        forkAnchor.position.x = 0.095;
        palletFork.add(forkAnchor);
        gearTrainGroup.add(palletFork);

        // Balance Wheel & Ultra-Fine Hairspring at (-0.34, -0.31) — hero skeleton focal point
        const balanceGroup = new THREE.Group();
        balanceGroup.position.set(-0.34, -0.31, 0.02);

        const balanceRim = new THREE.Mesh(
            new THREE.TorusGeometry(0.255, 0.022, 14, 56),
            champagneGold
        );
        balanceGroup.add(balanceRim);

        for (let b = 0; b < 3; b++) {
            const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.02, 0.014), champagneGold);
            spoke.rotation.z = (b * Math.PI) / 3;
            balanceGroup.add(spoke);
        }
        // Micro regulating screws around balance rim
        for (let w = 0; w < 12; w++) {
            const ang = (w / 12) * Math.PI * 2;
            const wt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.032, 8), polishedSteel);
            wt.position.set(Math.cos(ang) * 0.275, Math.sin(ang) * 0.275, 0);
            wt.rotation.z = ang + Math.PI / 2;
            balanceGroup.add(wt);
        }

        const hairspring = createFineSpiral(THREE, 0.045, 0.175, 5.2, 0.0042, hairspringMat);
        hairspring.position.z = 0.018;
        balanceGroup.add(hairspring);

        const balanceHub = new THREE.Mesh(
            new THREE.CylinderGeometry(0.042, 0.042, 0.045, 16),
            polishedSteel
        );
        balanceHub.rotation.x = Math.PI / 2;
        balanceGroup.add(balanceHub);

        const balanceJewel = new THREE.Mesh(
            new THREE.CylinderGeometry(0.024, 0.024, 0.052, 16),
            mutedRubyMat
        );
        balanceJewel.rotation.x = Math.PI / 2;
        balanceGroup.add(balanceJewel);

        gearTrainGroup.add(balanceGroup);
        watchAssembly.add(gearTrainGroup);

        // =====================================================================
        // 5. OPENWORKED SKELETON BRIDGES (CHAMFERED DARK RHODIUM + GOLD COCK)
        // =====================================================================
        const skeletonBridges = new THREE.Group();

        // Sculpted Y-shaped upper skeleton bridge leaving gears & balance wheel prominently exposed
        const makeBridgeBar = (x1, y1, x2, y2, width, zPos, mat) => {
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy);
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, width, 0.032), mat);
            mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, zPos);
            mesh.rotation.z = Math.atan2(dy, dx);
            return mesh;
        };

        skeletonBridges.add(makeBridgeBar(-0.82, 0.44, -0.34, 0.3, 0.095, 0.035, skeletonBridgeMat));
        skeletonBridges.add(makeBridgeBar(-0.34, 0.3, 0.0, 0.0, 0.088, 0.035, skeletonBridgeMat));
        skeletonBridges.add(makeBridgeBar(0.0, 0.0, 0.78, 0.36, 0.085, 0.035, skeletonBridgeMat));
        skeletonBridges.add(makeBridgeBar(0.0, 0.0, 0.04, -0.43, 0.075, 0.032, skeletonBridgeMat));
        skeletonBridges.add(makeBridgeBar(0.04, -0.43, 0.42, -0.22, 0.068, 0.032, skeletonBridgeMat));

        // Champagne-gold balance cock spanning cleanly across the balance wheel
        skeletonBridges.add(makeBridgeBar(-0.84, -0.46, -0.34, -0.31, 0.072, 0.056, roseGoldSatin));
        const balanceCockCap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.062, 0.068, 0.034, 24),
            champagneGold
        );
        balanceCockCap.rotation.x = Math.PI / 2;
        balanceCockCap.position.set(-0.34, -0.31, 0.056);
        skeletonBridges.add(balanceCockCap);

        // Micro-scaled ruby pivot bearings + heat-blued bridge screws
        const pivotCoords = [
            [-0.34, 0.3],
            [0.38, 0.26],
            [0.04, -0.43],
            [0.42, -0.22]
        ];
        pivotCoords.forEach(([px, py]) => {
            const chaton = new THREE.Mesh(
                new THREE.TorusGeometry(0.032, 0.008, 10, 24),
                champagneGold
            );
            chaton.position.set(px, py, 0.052);
            skeletonBridges.add(chaton);

            const ruby = new THREE.Mesh(
                new THREE.CylinderGeometry(0.023, 0.023, 0.018, 16),
                mutedRubyMat
            );
            ruby.rotation.x = Math.PI / 2;
            ruby.position.set(px, py, 0.052);
            skeletonBridges.add(ruby);
        });

        const screwCoords = [
            [-0.76, 0.42],
            [0.7, 0.32],
            [-0.78, -0.44],
            [0.54, -0.18],
            [-0.14, 0.14]
        ];
        screwCoords.forEach(([sx, sy]) => {
            const screw = new THREE.Mesh(
                new THREE.CylinderGeometry(0.024, 0.024, 0.02, 16),
                bluedScrewMat
            );
            screw.rotation.x = Math.PI / 2;
            screw.position.set(sx, sy, 0.054);
            skeletonBridges.add(screw);
        });

        watchAssembly.add(skeletonBridges);

        // =====================================================================
        // 6. OPEN SKELETON CHAPTER RING & APPLIED CHAMPAGNE-GOLD INDICES
        // =====================================================================
        const chapterRingGroup = new THREE.Group();

        const chapterRingMat = new THREE.MeshStandardMaterial({
            map: createChapterRingTexture(THREE),
            transparent: true,
            roughness: 0.45,
            metalness: 0.35
        });
        const chapterDisc = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.045, 84), chapterRingMat);
        chapterDisc.position.z = 0.088;
        chapterRingGroup.add(chapterDisc);

        // Sloped champagne-gold inner rehaut bezel
        const innerRehaut = new THREE.Mesh(
            new THREE.TorusGeometry(0.84, 0.014, 12, 84),
            champagneGold
        );
        innerRehaut.position.z = 0.092;
        chapterRingGroup.add(innerRehaut);

        // 12 slim applied champagne-gold faceted baton hour markers
        for (let h = 0; h < 12; h++) {
            const ang = (h / 12) * Math.PI * 2;
            const isTwelve = h === 0;
            const isCardinal = h % 3 === 0;
            if (isTwelve) {
                [-0.032, 0.032].forEach(offset => {
                    const bar = new THREE.Mesh(
                        new THREE.BoxGeometry(0.024, 0.145, 0.024),
                        champagneGold
                    );
                    bar.position.set(offset, 0.915, 0.104);
                    chapterRingGroup.add(bar);
                });
            } else {
                const len = isCardinal ? 0.14 : 0.115;
                const w = isCardinal ? 0.028 : 0.022;
                const bar = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.022), champagneGold);
                const r = 0.92;
                bar.position.set(Math.sin(ang) * r, Math.cos(ang) * r, 0.103);
                bar.rotation.z = -ang;
                chapterRingGroup.add(bar);
            }
        }

        watchAssembly.add(chapterRingGroup);

        // =====================================================================
        // 7. SLIM SKELETONIZED DAUPHINE HANDS
        // =====================================================================
        const handsGroup = new THREE.Group();
        handsGroup.position.z = 0.132;

        const makeDauphineHand = (length, width, zOff, mat) => {
            const holder = new THREE.Group();
            const shape = new THREE.Shape();
            shape.moveTo(0, -0.11);
            shape.lineTo(width, 0.04);
            shape.lineTo(0, length);
            shape.lineTo(-width, 0.04);
            shape.closePath();

            const geo = new THREE.ExtrudeGeometry(shape, {
                depth: 0.014,
                bevelEnabled: true,
                bevelThickness: 0.004,
                bevelSize: 0.003,
                bevelSegments: 2
            });
            geo.translate(0, 0, -0.007);
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.z = zOff;
            holder.add(mesh);

            // Subtle ivory lume inlay strip on hand tip
            const lume = new THREE.Mesh(
                new THREE.BoxGeometry(width * 0.42, length * 0.42, 0.017),
                new THREE.MeshStandardMaterial({
                    color: 0xf4f0e4,
                    emissive: 0x3b3526,
                    emissiveIntensity: 0.35,
                    roughness: 0.35
                })
            );
            lume.position.set(0, length * 0.56, zOff + 0.002);
            holder.add(lume);
            return holder;
        };

        // Classic horological 10:10 starting posture
        const hourHand = makeDauphineHand(0.56, 0.042, 0.0, champagneGold);
        hourHand.rotation.z = 0.52; // ~10 o'clock
        handsGroup.add(hourHand);

        const minuteHand = makeDauphineHand(0.84, 0.032, 0.022, champagneGold);
        minuteHand.rotation.z = -1.04; // ~10 past
        handsGroup.add(minuteHand);

        const secondHand = new THREE.Group();
        const secNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.011, 1.04, 0.008), polishedSteel);
        secNeedle.position.set(0, 0.34, 0.042);
        secondHand.add(secNeedle);
        const secTail = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.009, 10, 24), champagneGold);
        secTail.position.set(0, -0.18, 0.042);
        secondHand.add(secTail);
        secondHand.rotation.z = 2.35;
        handsGroup.add(secondHand);

        const centerCap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.048, 0.056, 0.064, 24),
            champagneGold
        );
        centerCap.rotation.x = Math.PI / 2;
        centerCap.position.z = 0.024;
        handsGroup.add(centerCap);

        watchAssembly.add(handsGroup);

        // =====================================================================
        // 8. WARM CHAMPAGNE/ROSE-GOLD STEPPED BEZEL, SAPPHIRE CRYSTAL & CROWN
        // =====================================================================
        const bezelGroup = new THREE.Group();

        const bezelProfile = [
            new THREE.Vector2(1.01, 0.11),
            new THREE.Vector2(1.19, 0.11),
            new THREE.Vector2(1.22, 0.17),
            new THREE.Vector2(1.16, 0.24),
            new THREE.Vector2(1.05, 0.245),
            new THREE.Vector2(1.01, 0.19),
            new THREE.Vector2(1.01, 0.11)
        ];
        const bezelGeo = new THREE.LatheGeometry(bezelProfile, 84);
        bezelGeo.rotateX(Math.PI / 2);
        bezelGroup.add(new THREE.Mesh(bezelGeo, champagneGold));

        // Subtle satin steel outer bezel accent ring
        const bezelAccent = new THREE.Mesh(
            new THREE.TorusGeometry(1.205, 0.016, 14, 84),
            polishedSteel
        );
        bezelAccent.position.z = 0.145;
        bezelGroup.add(bezelAccent);

        // Domed sapphire crystal
        const crystalGeo = new THREE.SphereGeometry(
            1.025,
            64,
            24,
            0,
            Math.PI * 2,
            0,
            Math.PI * 0.21
        );
        crystalGeo.rotateX(Math.PI / 2);
        const crystalMesh = new THREE.Mesh(crystalGeo, sapphireMat);
        crystalMesh.position.z = -0.68;
        bezelGroup.add(crystalMesh);

        watchAssembly.add(bezelGroup);

        // Fluted champagne-gold crown assembly (glides in from +X)
        const crownGroup = new THREE.Group();
        crownGroup.position.set(1.33, 0, 0.01);

        const crownTube = new THREE.Mesh(
            new THREE.CylinderGeometry(0.068, 0.068, 0.12, 24),
            polishedSteel
        );
        crownTube.rotation.z = Math.PI / 2;
        crownTube.position.x = -0.07;
        crownGroup.add(crownTube);

        const crownBody = new THREE.Mesh(
            new THREE.CylinderGeometry(0.145, 0.138, 0.14, 32),
            champagneGold
        );
        crownBody.rotation.z = Math.PI / 2;
        crownGroup.add(crownBody);

        // 18 knurled flutes around crown perimeter
        for (let f = 0; f < 18; f++) {
            const a = (f / 18) * Math.PI * 2;
            const flute = new THREE.Mesh(
                new THREE.BoxGeometry(0.12, 0.016, 0.016),
                roseGoldSatin
            );
            flute.position.set(0, Math.cos(a) * 0.145, Math.sin(a) * 0.145);
            crownGroup.add(flute);
        }

        const crownCap = new THREE.Mesh(
            new THREE.SphereGeometry(0.11, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
            champagneGold
        );
        crownCap.rotation.z = -Math.PI / 2;
        crownCap.position.x = 0.062;
        crownGroup.add(crownCap);

        watchAssembly.add(crownGroup);

        // =====================================================================
        // 9. TWO-TONE INTEGRATED BRACELET (BRUSHED STEEL + ROSE-GOLD CENTER)
        // =====================================================================
        const braceletTop = new THREE.Group();
        const braceletBottom = new THREE.Group();
        const topLinks = [];
        const bottomLinks = [];

        const linkCount = 6;
        for (let i = 0; i < linkCount; i++) {
            const frac = i / (linkCount - 1);
            const width = lerp(0.96, 0.78, frac);
            const rowTop = createTwoToneLinkRow(THREE, width, 0.21, 0.105, brushedSteel, champagneGold);
            const yT = 1.24 + i * 0.215;
            const zT = -0.09 - Math.pow(i, 1.55) * 0.095;
            const rxT = 0.16 + i * 0.17;
            rowTop.userData.targetPos = new THREE.Vector3(0, yT, zT);
            rowTop.userData.targetRotX = rxT;
            rowTop.position.copy(rowTop.userData.targetPos);
            rowTop.rotation.x = rxT;
            braceletTop.add(rowTop);
            topLinks.push(rowTop);

            const rowBot = createTwoToneLinkRow(THREE, width, 0.21, 0.105, brushedSteel, champagneGold);
            const yB = -(1.24 + i * 0.215);
            const zB = -0.09 - Math.pow(i, 1.55) * 0.095;
            const rxB = -(0.16 + i * 0.17);
            rowBot.userData.targetPos = new THREE.Vector3(0, yB, zB);
            rowBot.userData.targetRotX = rxB;
            rowBot.position.copy(rowBot.userData.targetPos);
            rowBot.rotation.x = rxB;
            braceletBottom.add(rowBot);
            bottomLinks.push(rowBot);
        }

        watchAssembly.add(braceletTop);
        watchAssembly.add(braceletBottom);

        return {
            root,
            watchAssembly,
            pedestalGroup,
            spotlightCone,
            coneMat,
            poolMat,
            parts: {
                caseCore,
                movementBack,
                gearTrainGroup,
                skeletonBridges,
                chapterRingGroup,
                handsGroup,
                bezelGroup,
                crownGroup,
                braceletTop,
                braceletBottom,
                topLinks,
                bottomLinks
            },
            mechanism: {
                barrelGroup,
                centerWheel,
                thirdWheel,
                fourthWheel,
                escapeWheel,
                palletFork,
                balanceGroup,
                hairspring,
                hourHand,
                minuteHand,
                secondHand
            }
        };
    }

    function createOverlayDom() {
        const el = document.createElement('section');
        el.id = 'tcCinematicIntro';
        el.className = 'tc-intro-stage';
        el.setAttribute('aria-label', 'TimeCraft Skeleton Mechanical Watch Introduction');
        el.innerHTML = `
          <div class="tc-intro-spotlight" aria-hidden="true"></div>
          <div class="tc-intro-phase-badge" id="tcIntroPhaseLabel" aria-hidden="true">01 &middot; Studio Emergence</div>
          <button type="button" class="tc-intro-skip" id="tcIntroSkipBtn">Skip Intro</button>
          <div class="tc-intro-canvas-wrap" id="tcIntroCanvasWrap"></div>
          <div class="tc-intro-copy">
            <div class="tc-intro-eyebrow">Maison de Haute Horlogerie &middot; Skeleton Calibre</div>
            <h1 class="tc-intro-brand">TIMECRAFT</h1>
            <div class="tc-intro-rule" aria-hidden="true"></div>
            <p class="tc-intro-tagline">TIMELESS CRAFT. ENDLESS ELEGANCE.</p>
            <div class="tc-intro-actions">
              <button type="button" class="tc-intro-cta" id="tcIntroExploreBtn">Explore Collection</button>
            </div>
          </div>
          <div class="tc-intro-progress" aria-hidden="true">
            <span class="tc-intro-progress-fill" id="tcIntroProgressFill"></span>
          </div>
        `;
        return el;
    }

    function mountFallbackEmblem(canvasWrap) {
        if (!canvasWrap) return;
        canvasWrap.innerHTML = `
          <div class="tc-intro-fallback-emblem" aria-hidden="true">
            <span>TC</span>
          </div>`;
    }

    function launchIntro(forceReplay) {
        if (!forceReplay) {
            if (hasBootedOnce) return;
            try {
                if (sessionStorage.getItem(INTRO_SEEN_KEY) === '1') return;
            } catch {}
        }
        if (prefersReducedMotion() && !forceReplay) {
            try { sessionStorage.setItem(INTRO_SEEN_KEY, '1'); } catch {}
            return;
        }
        hasBootedOnce = true;

        if (activeDismissFn) {
            activeDismissFn(true);
            activeDismissFn = null;
        }

        const existing = document.getElementById('tcCinematicIntro');
        if (existing) existing.remove();

        const overlay = createOverlayDom();
        document.body.appendChild(overlay);
        document.documentElement.classList.add('tc-intro-lock');
        document.body.classList.add('tc-intro-lock');

        const canvasWrap = overlay.querySelector('#tcIntroCanvasWrap');
        const skipBtn = overlay.querySelector('#tcIntroSkipBtn');
        const exploreBtn = overlay.querySelector('#tcIntroExploreBtn');
        const phaseLabel = overlay.querySelector('#tcIntroPhaseLabel');

        let disposed = false;
        let rafId = 0;
        let renderer = null;
        let onResize = null;
        const timers = [];

        function dismiss(immediate) {
            if (disposed) return;
            disposed = true;
            activeDismissFn = null;
            timers.forEach(clearTimeout);
            if (rafId) cancelAnimationFrame(rafId);
            if (onResize) window.removeEventListener('resize', onResize);
            document.removeEventListener('keydown', onKeyDown);

            try { sessionStorage.setItem(INTRO_SEEN_KEY, '1'); } catch {}

            if (immediate) {
                if (renderer) {
                    try { renderer.dispose(); } catch {}
                }
                overlay.remove();
                document.documentElement.classList.remove('tc-intro-lock');
                document.body.classList.remove('tc-intro-lock');
                return;
            }

            overlay.classList.add('is-exiting');
            document.documentElement.classList.remove('tc-intro-lock');
            document.body.classList.remove('tc-intro-lock');
            setTimeout(() => {
                if (renderer) {
                    try { renderer.dispose(); } catch {}
                }
                overlay.remove();
            }, 680);
        }

        activeDismissFn = dismiss;

        function onKeyDown(e) {
            if (e.key === 'Escape') dismiss(false);
        }
        document.addEventListener('keydown', onKeyDown);
        skipBtn.addEventListener('click', () => dismiss(false));
        exploreBtn.addEventListener('click', () => {
            dismiss(false);
            const target = document.getElementById('featured') || document.querySelector('main');
            if (target) {
                setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 240);
            }
        });

        // Strict 8000ms UI timeline milestones
        timers.push(setTimeout(() => overlay.classList.add('stage-spotlight'), 90));
        timers.push(setTimeout(() => overlay.classList.add('stage-watch'), 220));
        timers.push(setTimeout(() => {
            if (phaseLabel) phaseLabel.innerHTML = '02 &middot; Calibre Assembly';
        }, 1000));
        timers.push(setTimeout(() => {
            if (phaseLabel) phaseLabel.innerHTML = '03 &middot; Escapement &amp; Gear Train';
        }, 4500));
        timers.push(setTimeout(() => {
            if (phaseLabel) phaseLabel.innerHTML = '04 &middot; Maison TimeCraft';
            overlay.classList.add('stage-brand');
        }, 6000));
        timers.push(setTimeout(() => overlay.classList.add('stage-tagline'), 6350));
        timers.push(setTimeout(() => overlay.classList.add('stage-cta'), 6720));
        timers.push(setTimeout(() => dismiss(false), TOTAL_DURATION_MS));

        // Mount Three.js scene
        loadThreeScript().then((THREE) => {
            if (disposed) return;

            const width = canvasWrap.clientWidth || window.innerWidth;
            const height = canvasWrap.clientHeight || window.innerHeight;
            const isMobile = width < 768;

            const scene = new THREE.Scene();
            scene.background = new THREE.Color(0x0d0f12);
            scene.fog = new THREE.FogExp2(0x0d0f12, 0.055);

            const camera = new THREE.PerspectiveCamera(isMobile ? 42 : 34, width / height, 0.1, 60);
            camera.position.set(0, 0.65, isMobile ? 7.8 : 6.4);

            try {
                renderer = new THREE.WebGLRenderer({
                    antialias: true,
                    alpha: false,
                    powerPreference: 'high-performance'
                });
            } catch {
                mountFallbackEmblem(canvasWrap);
                return;
            }

            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            renderer.setSize(width, height);
            renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.toneMappingExposure = 1.18;
            renderer.outputColorSpace = THREE.SRGBColorSpace;
            canvasWrap.appendChild(renderer.domElement);

            scene.environment = createStudioEnvMap(THREE, renderer);

            // Studio Lighting Rig
            const ambient = new THREE.AmbientLight(0x1b2028, 0.35);
            scene.add(ambient);

            // Overhead champagne-gold spotlight onto watch + glossy pedestal
            const spotOverhead = new THREE.SpotLight(0xffe7be, 0, 18, Math.PI / 4.2, 0.68, 1.25);
            spotOverhead.position.set(0.25, 6.2, 2.2);
            spotOverhead.target.position.set(0, -0.35, 0);
            scene.add(spotOverhead);
            scene.add(spotOverhead.target);

            // Soft warm key light
            const keyLight = new THREE.DirectionalLight(0xf6d59c, 0);
            keyLight.position.set(4.5, 3.8, 5.0);
            scene.add(keyLight);

            // Crisp cool stainless-steel rim light
            const rimLight = new THREE.DirectionalLight(0xd4e2f8, 0);
            rimLight.position.set(-5.0, 2.4, -2.5);
            scene.add(rimLight);

            // Warm under-fill bounce from glossy pedestal
            const underFill = new THREE.PointLight(0xc5a059, 0, 8);
            underFill.position.set(0, -1.65, 1.4);
            scene.add(underFill);

            const showcase = buildSkeletonShowcase(THREE);
            scene.add(showcase.root);

            const { parts, mechanism, watchAssembly, coneMat, poolMat } = showcase;

            onResize = () => {
                if (disposed || !renderer) return;
                const w = canvasWrap.clientWidth || window.innerWidth;
                const h = canvasWrap.clientHeight || window.innerHeight;
                camera.aspect = w / h;
                camera.fov = w < 768 ? 42 : 34;
                camera.updateProjectionMatrix();
                renderer.setSize(w, h);
            };
            window.addEventListener('resize', onResize);

            const startTime = performance.now();
            let lastTime = startTime;
            let mechAngle = 0;

            function animate(now) {
                if (disposed) return;
                rafId = requestAnimationFrame(animate);

                const elapsed = Math.min(now - startTime, TOTAL_DURATION_MS);
                const dt = Math.min((now - lastTime) / 1000, 0.05);
                lastTime = now;

                // -------------------------------------------------------------
                // LIGHTING ENVELOPE (0–1000ms emergence -> full studio glow)
                // -------------------------------------------------------------
                const spotIn = easeOutCubic(subProgress(elapsed, 0, 1200));
                const fullStudio = easeOutCubic(subProgress(elapsed, 950, 2600));
                spotOverhead.intensity = lerp(0.0, 26.0, spotIn) + fullStudio * 8.0;
                keyLight.intensity = lerp(0.0, 2.25, fullStudio);
                rimLight.intensity = lerp(0.0, 2.45, easeOutCubic(subProgress(elapsed, 300, 2100)));
                underFill.intensity = lerp(0.0, 1.55, fullStudio);
                coneMat.opacity = lerp(0.0, 0.068, spotIn);
                poolMat.opacity = lerp(0.0, 0.88, spotIn);

                // -------------------------------------------------------------
                // PARTS JOINING ("JOIN ALL PARTS") — 1000ms to 4500ms
                // -------------------------------------------------------------
                // Each sub-assembly glides smoothly from separated space -> 0 (joined)
                const joinCase = easeOutQuart(subProgress(elapsed, 900, 2200));
                const joinMainplate = easeOutQuart(subProgress(elapsed, 1100, 2500));
                const joinGears = easeOutQuart(subProgress(elapsed, 1300, 2850));
                const joinBridges = easeOutQuart(subProgress(elapsed, 1750, 3250));
                const joinChapter = easeOutQuart(subProgress(elapsed, 2100, 3550));
                const joinHands = easeOutQuart(subProgress(elapsed, 2450, 3800));
                const joinBezel = easeOutQuart(subProgress(elapsed, 2700, 4150));
                const joinCrown = easeOutQuart(subProgress(elapsed, 2900, 4250));
                const joinBracelet = easeOutQuart(subProgress(elapsed, 2550, 4450));

                // Case core settles softly from slightly above
                parts.caseCore.position.set(0, lerp(0.45, 0, joinCase), lerp(-0.5, 0, joinCase));

                // Openworked mainplate glides forward from back
                parts.movementBack.position.set(0, 0, lerp(-1.15, 0, joinMainplate));

                // Gear train glides axially from rear into case
                parts.gearTrainGroup.position.set(0, 0, lerp(-0.78, 0, joinGears));

                // Skeleton bridges lock in from front
                parts.skeletonBridges.position.set(0, 0, lerp(0.75, 0, joinBridges));

                // Open chapter ring & applied indices glide in from front
                parts.chapterRingGroup.position.set(0, 0, lerp(1.18, 0, joinChapter));

                // Slim Dauphine hands settle onto cannon pinion
                parts.handsGroup.position.set(0, 0, lerp(1.62, 0.132, joinHands));

                // Champagne/rose-gold bezel & domed sapphire crystal seal from front
                parts.bezelGroup.position.set(0, 0, lerp(2.05, 0, joinBezel));

                // Fluted crown glides horizontally into +X crown guards
                parts.crownGroup.position.set(lerp(2.45, 1.33, joinCrown), 0, 0.01);

                // Two-tone bracelet links stagger-join vertically into the lugs
                parts.topLinks.forEach((link, idx) => {
                    const lt = easeOutQuart(clamp01((joinBracelet * 1.35) - idx * 0.07));
                    const tp = link.userData.targetPos;
                    link.position.set(0, tp.y + lerp(1.4 + idx * 0.25, 0, lt), tp.z - lerp(0.55, 0, lt));
                    link.rotation.x = link.userData.targetRotX;
                });
                parts.bottomLinks.forEach((link, idx) => {
                    const lt = easeOutQuart(clamp01((joinBracelet * 1.35) - idx * 0.07));
                    const tp = link.userData.targetPos;
                    link.position.set(0, tp.y - lerp(1.4 + idx * 0.25, 0, lt), tp.z - lerp(0.55, 0, lt));
                    link.rotation.x = link.userData.targetRotX;
                });

                // -------------------------------------------------------------
                // WORKING MECHANICAL MOVEMENT (ramps up cleanly as parts join)
                // -------------------------------------------------------------
                const runFactor = easeInOutCubic(subProgress(elapsed, 3600, 4600));
                const speedScale = lerp(0.18, 1.0, runFactor);
                mechAngle += dt * speedScale;

                // 4 Hz (28,800 vph) realistic balance wheel oscillation
                const osc = Math.sin(elapsed * 0.001 * Math.PI * 2 * 4.0) * 0.56 * speedScale;
                mechanism.balanceGroup.rotation.z = osc;
                const breath = 1 + Math.sin(elapsed * 0.001 * Math.PI * 2 * 4.0) * 0.032 * speedScale;
                mechanism.hairspring.scale.set(breath, breath, 1);

                // Coupled gear train ratios (smooth, measured horological motion)
                mechanism.barrelGroup.rotation.z = mechAngle * 0.22;
                mechanism.centerWheel.rotation.z = -mechAngle * 0.55;
                mechanism.thirdWheel.rotation.z = mechAngle * 1.18;
                mechanism.fourthWheel.rotation.z = -mechAngle * 2.15;
                mechanism.escapeWheel.rotation.z = mechAngle * 4.6;
                mechanism.palletFork.rotation.z = Math.sin(elapsed * 0.001 * Math.PI * 2 * 4.0) * 0.14 * speedScale;

                // Sweep seconds, minute & hour hands visibly operating
                mechanism.secondHand.rotation.z = 2.35 - mechAngle * 0.95;
                mechanism.minuteHand.rotation.z = -1.04 - mechAngle * 0.08;
                mechanism.hourHand.rotation.z = 0.52 - mechAngle * 0.015;

                // -------------------------------------------------------------
                // CONTROLLED CAMERA & WATCH CHOREOGRAPHY (NO FAST SPIN / BOUNCE)
                // -------------------------------------------------------------
                const hoverY = 0.34 + Math.sin(elapsed * 0.0018) * 0.035;
                let camX = 0;
                let camY = 0.45;
                let camZ = isMobile ? 7.6 : 6.1;
                let lookY = 0.12;
                let watchRotY = -0.34;
                let watchRotX = 0.16;

                if (elapsed < 1000) {
                    // 0–1000ms: Darkness & spotlight emergence
                    const t = easeOutCubic(subProgress(elapsed, 0, 1000));
                    camX = lerp(-0.55, -0.38, t);
                    camY = lerp(0.85, 0.58, t);
                    camZ = lerp(isMobile ? 8.3 : 6.9, isMobile ? 7.7 : 6.25, t);
                    lookY = 0.1;
                    watchRotY = lerp(-0.52, -0.44, t);
                    watchRotX = lerp(0.22, 0.18, t);
                } else if (elapsed < 4500) {
                    // 1000–4500ms: Slow controlled orbital sweep while parts join
                    const t = easeInOutCubic(subProgress(elapsed, 1000, 4500));
                    camX = lerp(-0.38, 0.65, t);
                    camY = lerp(0.58, 0.28, t);
                    camZ = lerp(isMobile ? 7.7 : 6.25, isMobile ? 6.4 : 5.15, t);
                    lookY = lerp(0.1, 0.25, t);
                    watchRotY = lerp(-0.44, 0.24, t);
                    watchRotX = lerp(0.18, 0.08, t);
                } else if (elapsed < 6000) {
                    // 4500–6000ms: Macro focus onto oscillating skeleton balance wheel & gears
                    const t = easeInOutCubic(subProgress(elapsed, 4500, 6000));
                    camX = lerp(0.65, -0.24, t);
                    camY = lerp(0.28, 0.16, t);
                    camZ = lerp(isMobile ? 6.4 : 5.15, isMobile ? 4.45 : 3.45, t);
                    lookY = lerp(0.25, 0.24, t);
                    watchRotY = lerp(0.24, -0.1, t);
                    watchRotX = lerp(0.08, 0.03, t);
                } else {
                    // 6000–8000ms: Hero framing above dark glossy pedestal + brand reveal
                    const t = easeOutCubic(subProgress(elapsed, 6000, 7400));
                    camX = lerp(-0.24, 0.0, t);
                    camY = lerp(0.16, -0.08, t);
                    camZ = lerp(isMobile ? 4.45 : 3.45, isMobile ? 7.45 : 5.95, t);
                    lookY = lerp(0.24, -0.34, t);
                    watchRotY = lerp(-0.1, 0.14, t);
                    watchRotX = lerp(0.03, 0.1, t);
                }

                watchAssembly.position.y = hoverY + (elapsed >= 6000
                    ? lerp(0, 0.24, easeOutCubic(subProgress(elapsed, 6000, 7200)))
                    : 0);
                watchAssembly.rotation.y = watchRotY;
                watchAssembly.rotation.x = watchRotX;

                camera.position.set(camX, camY, camZ);
                camera.lookAt(0, lookY, 0);

                renderer.render(scene, camera);
            }

            rafId = requestAnimationFrame(animate);
        }).catch(() => {
            if (!disposed) mountFallbackEmblem(canvasWrap);
        });
    }

    function initIntro() {
        const path = window.location.pathname || '/';
        const isHome = path === '/' || path === '/index.html' || path.endsWith('/index.html');
        if (!isHome) return;
        launchIntro(false);
    }

    const introApi = {
        replay: () => launchIntro(true),
        dismiss: () => {
            if (activeDismissFn) activeDismissFn(false);
        }
    };
    window.TCIntro = introApi;
    window.TCCinematicIntro = introApi;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initIntro, { once: true });
    } else {
        initIntro();
    }
})();
