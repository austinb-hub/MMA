// Per-vertex ambient occlusion for the body bake. Reads raw floats/ints on stdin-named files, median-split BVH, cosine-weighted rays.
// build+run by skins.py: ao verts.f32 normals.f32 tris.u32 out.f32 rays maxdist
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <vector>
struct V { float x, y, z; };
static V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
template <class T> std::vector<T> rd(const char *p) { FILE *f = fopen(p, "rb"); fseek(f, 0, SEEK_END); long n = ftell(f); rewind(f); std::vector<T> v(n / sizeof(T)); if (fread(v.data(), 1, n, f) != (size_t)n) exit(1); fclose(f); return v; }
struct N { V lo, hi; int a, b, l, r; };
std::vector<V> P, Nr; std::vector<uint32_t> T; std::vector<int> ord; std::vector<N> bvh;
int build(int a, int b) {
  N n{{1e9, 1e9, 1e9}, {-1e9, -1e9, -1e9}, a, b, -1, -1};
  for (int i = a; i < b; i++) for (int k = 0; k < 3; k++) { V p = P[T[ord[i] * 3 + k]]; n.lo = {std::min(n.lo.x, p.x), std::min(n.lo.y, p.y), std::min(n.lo.z, p.z)}; n.hi = {std::max(n.hi.x, p.x), std::max(n.hi.y, p.y), std::max(n.hi.z, p.z)}; }
  int id = bvh.size(); bvh.push_back(n); if (b - a <= 6) return id;
  V e = n.hi - n.lo; int ax = e.x > e.y && e.x > e.z ? 0 : e.y > e.z ? 1 : 2, m = (a + b) / 2;
  auto key = [&](int t) { float s = 0; for (int k = 0; k < 3; k++) { V p = P[T[t * 3 + k]]; s += ax == 0 ? p.x : ax == 1 ? p.y : p.z; } return s; };
  std::nth_element(ord.begin() + a, ord.begin() + m, ord.begin() + b, [&](int i, int j) { return key(i) < key(j); });
  int l = build(a, m), r = build(m, b); bvh[id].l = l; bvh[id].r = r; return id;
}
float trace(V o, V d, float mx) {
  V inv{1 / d.x, 1 / d.y, 1 / d.z}; int st[64], sp = 0; st[sp++] = 0; float best = mx;
  while (sp) {
    N &n = bvh[st[--sp]]; float t0 = 0, t1 = best; float a, b;
    a = (n.lo.x - o.x) * inv.x; b = (n.hi.x - o.x) * inv.x; t0 = std::max(t0, std::min(a, b)); t1 = std::min(t1, std::max(a, b));
    a = (n.lo.y - o.y) * inv.y; b = (n.hi.y - o.y) * inv.y; t0 = std::max(t0, std::min(a, b)); t1 = std::min(t1, std::max(a, b));
    a = (n.lo.z - o.z) * inv.z; b = (n.hi.z - o.z) * inv.z; t0 = std::max(t0, std::min(a, b)); t1 = std::min(t1, std::max(a, b));
    if (t0 > t1) continue; if (n.l >= 0) { st[sp++] = n.l; st[sp++] = n.r; continue; }
    for (int i = n.a; i < n.b; i++) { V p = P[T[ord[i] * 3]], e1 = P[T[ord[i] * 3 + 1]] - p, e2 = P[T[ord[i] * 3 + 2]] - p, h = cross(d, e2); float det = dot(e1, h); if (std::fabs(det) < 1e-12f) continue; float f = 1 / det; V s = o - p; float u = f * dot(s, h); if (u < 0 || u > 1) continue; V q = cross(s, e1); float v = f * dot(d, q); if (v < 0 || u + v > 1) continue; float t = f * dot(e2, q); if (t > 1e-4f && t < best) best = t; }
  }
  return best;
}
int main(int c, char **a) {
  P = rd<V>(a[1]); Nr = rd<V>(a[2]); T = rd<uint32_t>(a[3]); int R = atoi(a[5]); float mx = atof(a[6]); ord.resize(T.size() / 3); for (size_t i = 0; i < ord.size(); i++) ord[i] = i; build(0, ord.size());
  std::vector<float> out(P.size());
  for (size_t i = 0; i < P.size(); i++) {
    V n = Nr[i], t = std::fabs(n.y) < .9f ? cross(n, V{0, 1, 0}) : cross(n, V{1, 0, 0}); float l = std::sqrt(dot(t, t)); t = {t.x / l, t.y / l, t.z / l}; V b = cross(n, t); float s = 0; V o{P[i].x + n.x * 1.5e-3f, P[i].y + n.y * 1.5e-3f, P[i].z + n.z * 1.5e-3f};
    for (int k = 0; k < R; k++) { float u = (k + .5f) / R, ph = k * 2.399963f + i * .7f, r = std::sqrt(u), z = std::sqrt(1 - u); V d{t.x * r * std::cos(ph) + b.x * r * std::sin(ph) + n.x * z, t.y * r * std::cos(ph) + b.y * r * std::sin(ph) + n.y * z, t.z * r * std::cos(ph) + b.z * r * std::sin(ph) + n.z * z}; float h = trace(o, d, mx); s += h >= mx ? 1 : std::pow(h / mx, .6f); }
    out[i] = s / R;
  }
  FILE *f = fopen(a[4], "wb"); fwrite(out.data(), 4, out.size(), f); fclose(f);
}
