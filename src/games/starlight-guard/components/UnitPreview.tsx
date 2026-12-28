import { useEffect, useRef, useState } from 'react';
import * as T from 'three';
import { buildTransformableUnit, createExhaustTexture } from '../starlightModels';
import type { TeamId, UnitForm, UnitSpecDef } from '../starlightTypes';

interface Props {
  unit: UnitSpecDef;
  form: UnitForm;
}

type View = { yaw: number; pitch: number; zoom: number };
function initial(form: UnitForm): View {
  return form === 'ship' ? { yaw: 0.84, pitch: 0.56, zoom: 1 } : { yaw: 0.48, pitch: 0.12, zoom: 1 };
}

// Only render on input or resize. The game keeps its own camera and animation
// clock while the pilot compares the blueprint with the actual flight rig.
export function UnitPreview({ unit, form }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [team, setTeam] = useState<TeamId>('blue');
  const [failed, setFailed] = useState(false);
  const view = useRef(initial(form));
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const draw = useRef(() => {});
  const mode = useRef(form);
  const activeTeam = useRef(team);
  useEffect(() => {
    activeTeam.current = team;
    draw.current();
  }, [team]);
  useEffect(() => {
    mode.current = form;
    view.current = initial(form);
    draw.current();
  }, [form]);

  useEffect(() => {
    const el = canvas.current!;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ canvas: el, alpha: true, antialias: true });
    } catch {
      setFailed(true);
      return;
    }
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(Math.min(1.65, window.devicePixelRatio));
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-3, 3, 3, -3, 0.1, 60);
    scene.add(new T.HemisphereLight(0xd3eaff, 0x536685, 1.12));
    const key = new T.DirectionalLight(0xfff2de, 2.75);
    key.position.set(3, 5, -4);
    const rim = new T.DirectionalLight(0x62deff, 3.6);
    rim.position.set(-4, 2, 3);
    scene.add(key, rim);
    const exhaust = createExhaustTexture();
    const rigs = new Map<TeamId, ReturnType<typeof buildTransformableUnit>>();
    function selectRig(team: TeamId) {
      let rig = rigs.get(team);
      if (!rig) {
        rig = buildTransformableUnit(unit, team, { exhaust }, true);
        rigs.set(team, rig);
        scene.add(rig.root);
      }
      for (const [side, model] of rigs) model.root.visible = side === team;
      return rig;
    }
    let frame = 0;
    function render() {
      frame = 0;
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      const ship = mode.current === 'ship';
      const { yaw, pitch, zoom } = view.current;
      const y = ship ? 0 : -0.75;
      const aspect = w / h;
      const height =
        Math.max(ship ? 6.5 : 6.12 * unit.scale, (ship ? 9 : unit.id === 'solaris-omega' ? 6.5 : 5.1) / aspect) / zoom;
      camera.top = height / 2;
      camera.bottom = -camera.top;
      camera.right = camera.top * aspect;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      camera.position.set(
        -15 * Math.sin(yaw) * Math.cos(pitch),
        y + 15 * Math.sin(pitch),
        -15 * Math.cos(yaw) * Math.cos(pitch),
      );
      camera.lookAt(0, y, 0);
      const rig = selectRig(activeTeam.current);
      rig.applyMorph(ship ? 1 : 0, 0, 0, 0, 0, 0, false, false, 1);
      renderer.render(scene, camera);
    }
    draw.current = () => {
      if (!frame) frame = requestAnimationFrame(render);
    };
    const resize = new ResizeObserver(() => {
      renderer.setSize(el.clientWidth, el.clientHeight, false);
      draw.current();
    });
    resize.observe(el);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      draw.current = () => {};
      const materials = new Set<T.Material>();
      scene.traverse((o) => {
        if (o instanceof T.Mesh) materials.add(o.material);
      });
      materials.forEach((m) => m.dispose());
      exhaust.dispose();
      renderer.resetState();
      renderer.dispose();
    };
  }, [unit]);

  function zoom(factor: number) {
    view.current.zoom = T.MathUtils.clamp(view.current.zoom * factor, 0.72, 2.5);
    draw.current();
  }
  return (
    <div className="relative w-full h-[60vh] min-h-[360px] max-h-[620px] bg-[radial-gradient(ellipse_at_center,#284054,#070f1e_76%)]">
      <canvas
        ref={canvas}
        className="block w-full h-full touch-none cursor-grab active:cursor-grabbing"
        aria-label={`${unit.code} 实装模型，可拖动旋转`}
        onPointerDown={(e) => {
          if (drag.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }}
        onLostPointerCapture={(e) => {
          if (e.pointerId === drag.current?.id) drag.current = null;
        }}
        onPointerMove={(e) => {
          const grip = drag.current;
          if (!grip || e.pointerId !== grip.id) return;
          view.current.yaw -= (e.clientX - grip.x) * 0.012;
          view.current.pitch = T.MathUtils.clamp(view.current.pitch + (e.clientY - grip.y) * 0.009, -1.48, 1.48);
          grip.x = e.clientX;
          grip.y = e.clientY;
          draw.current();
        }}
      />
      {failed ? (
        <div className="absolute inset-0 grid place-items-center text-sm text-slate-200">
          3D 预览不可用，请切换到静态图
        </div>
      ) : (
        <>
          <span className="absolute left-3 top-3 text-[11px] text-cyan-100 pointer-events-none">
            拖动旋转 · {form === 'mecha' ? '战甲' : '战舰'}
          </span>
          <div className="absolute right-2 bottom-2 flex gap-1 text-xs text-slate-100 [&>button]:bg-slate-900/90 [&>button]:border [&>button]:border-slate-500 [&>button]:px-3 [&>button]:py-2 [&>button]:cursor-pointer">
            <button type="button" onClick={() => setTeam(team === 'blue' ? 'red' : 'blue')}>
              {team === 'blue' ? '切换红队' : '切换蓝队'}
            </button>
            <button type="button" aria-label="缩小" onClick={() => zoom(0.8)}>
              −
            </button>
            <button type="button" aria-label="放大" onClick={() => zoom(1.25)}>
              ＋
            </button>
            <button
              type="button"
              onClick={() => {
                view.current = initial(form);
                draw.current();
              }}
            >
              复位
            </button>
          </div>
        </>
      )}
    </div>
  );
}
