/** Types for the package in vendor/mmanager-people, which comes without. Only what we use of it. */
declare module '*/mmanager-people/people.js' {
  import type * as THREE from 'three';
  import type { Looks, PersonData } from '*/mmanager-people/looks.js';
  export interface Uniform { type: string; many: number; start: number[] | boolean; blank?: string }
  export interface ShaderText { vertex: string; fragment: string; uniforms: Record<string, Uniform>; double: boolean; smooth: boolean; coverage: boolean }
  export interface Wound { on: 'body' | 'glove_l' | 'glove_r'; at: [number, number, number]; kind: 'cut' | 'bruise' | 'graze' | 'stain'; bad: number; age: number }
  export interface Dent { place: number[]; way: number[]; force: number; wide: number; ago: number }
  export class Kit {
    base: string; data: any; shaders: Record<string, ShaderText>; looks: Looks; hair: Map<string, unknown>; loader: { loadAsync(url: string): Promise<any> }; stacked: string[];
    static load(base: string): Promise<Kit>;
    model(name: string): Promise<THREE.Object3D>; moves(name: string): Promise<Record<string, THREE.AnimationClip>>;
    picture(name: string, repeat?: boolean): Promise<THREE.Texture>; lettering(text: string): Promise<{ picture: THREE.Texture; is: THREE.Vector2 }>; cut(id: string): Promise<any>;
    material(name: string, set?: Record<string, unknown>, without?: string[]): THREE.ShaderMaterial; person(p: PersonData): Promise<Person>;
  }
  export class Person {
    group: THREE.Group; scene: THREE.Object3D; bones: Record<string, THREE.Bone>; rest: Record<string, THREE.Matrix4>; person: PersonData; kit: Kit; lift: number;
    skins: THREE.ShaderMaterial[]; strands: THREE.ShaderMaterial[]; teeth: THREE.ShaderMaterial[]; face: THREE.ShaderMaterial; eyes: THREE.ShaderMaterial; head: THREE.SkinnedMesh; tail?: THREE.ShaderMaterial;
    shapes: Record<string, [THREE.Mesh, number][]>; mixer: { update(seconds: number): unknown }; nextBlink: number;
    wounds: Wound[]; dents: Dent[]; _pressed: [Record<string, THREE.IUniform>, Record<string, THREE.IUniform>];
    dent(b: { place?: number[]; way: number[]; force?: number; wide?: number; ago?: number }): Dent | null; place(at: number[]): { on: string; at: number[] } | null; setMarks(m: { sweat?: number; bruise?: number; cut?: number; body?: number; legs?: number }): void; setPrint(place: 'band' | 'left' | 'right', picture?: HTMLCanvasElement): void;
    shape(name: string, w: number): void; update(seconds: number): void; dispose(): void;
  }
}
declare module '*/mmanager-people/looks.js' {
  export interface Option { id: string; group: string; name: string; kind: 'slider' | 'pick' | 'colour' | 'part'; who?: string[]; min: number; max: number; step?: number; start: any; values: any[]; ends?: [string, string]; unit?: string }
  export interface PersonData { version: number; model: string; look: any }
  export class Looks { constructor(data: any); data: any; options(model: string): Option[]; plain(model: string): PersonData; value(p: PersonData, o: Option): any; put(p: PersonData, o: Option, v: any): void; finish(p: PersonData): PersonData; places(model: string): { id: 'band' | 'left' | 'right'; name: string }[]; name(p: PersonData, place: string): string; putName(p: PersonData, place: string, text: string): void; clean(text: string): string; random(model: string, r?: () => number): PersonData; toText(p: PersonData): string; fromText(t: string): PersonData | null }
}
