import * as T from 'three';

// Compact a static batch before WebGLRenderer uploads its instance data.
// The source transforms and colours never change. Surviving instances keep
// their original draw order, including when the camera crosses a boundary.
export function staticBatchView(mesh: T.InstancedMesh) {
  const matrix = new T.Matrix4();
  const tint = new T.Color();
  const bounds = new T.Sphere();
  mesh.geometry.computeBoundingSphere();
  mesh.computeBoundingSphere(); // Keep the outer bounds of the complete set.
  const items = Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, matrix);
    mesh.getColorAt(i, tint);
    const sphere = mesh.geometry.boundingSphere!.clone().applyMatrix4(matrix);
    return { matrix: matrix.clone(), tint: tint.clone(), sphere };
  });
  const ids = Int32Array.from(items, (_, index) => index);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
  return (view: T.Frustum, shadows: T.Frustum | null) => {
    let n = 0;
    let dirty = false;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      bounds.copy(item.sphere).applyMatrix4(mesh.matrixWorld);
      if (!view.intersectsSphere(bounds) && !(mesh.castShadow && shadows?.intersectsSphere(bounds))) continue;
      if (ids[n] !== i) {
        ids[n] = i;
        mesh.setMatrixAt(n, item.matrix);
        mesh.setColorAt(n, item.tint);
        dirty = true;
      }
      n++;
    }
    mesh.count = n;
    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  };
}
