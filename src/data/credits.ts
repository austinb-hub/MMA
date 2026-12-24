/** Whose work is in the game, as it is shown on the Credits screen. The full notes are in docs/CREDITS.md. */
export interface Credit { name: string; by: string; licence: string; url?: string }
export const CREDITS: readonly Credit[] = [
  { name: 'MMAnager', by: 'Bodies, skin, faces, hair and clothes', licence: '', url: 'https://github.com/austinb-hub/mmanager' },
  { name: 'HUTUBS HRTF database', by: 'Ears of the men, cut out, rescaled and fitted to our heads. F. Brinkmann, M. Dinakaran, R. Pelzer, J. J. Wohlgemuth, F. Seipl, S. Weinzierl, TU Berlin', licence: 'CC BY 4.0', url: 'https://doi.org/10.14279/depositonce-8487' },
  { name: 'ICT-FaceKit', by: 'Faces and expressions. Copyright (c) 2020 USC Institute for Creative Technologies', licence: 'MIT', url: 'https://github.com/ICT-VGL/ICT-FaceKit' },
  { name: 'Open Motion Data Project', by: 'Stance, strikes, footwork and walking, adapted. ACCAD, The Ohio State University', licence: 'CC BY 3.0', url: 'https://accad.osu.edu/research/motion-lab/mocap-system-and-data' },
  { name: 'CMU Graphics Lab Motion Capture Database', by: 'The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217', licence: '', url: 'http://mocap.cs.cmu.edu' },
  { name: 'MakeHuman and MPFB', by: 'Data Collection AB, Joel Palmius, Jonas Hauquier', licence: 'CC0 1.0', url: 'http://www.makehumancommunity.org' },
  { name: 'Human Base Meshes', by: 'Blender Studio, Dan Ulrich and others', licence: 'CC0 1.0', url: 'https://www.blender.org/download/demo-files/' },
  { name: 'three.js', by: 'three.js authors', licence: 'MIT', url: 'https://threejs.org' },
  { name: 'Trystero', by: 'Dan Motzenbecker', licence: 'MIT', url: 'https://github.com/dmotz/trystero' },
  { name: 'Archivo', by: 'The Archivo Project Authors, Omnibus-Type', licence: 'SIL OFL 1.1', url: 'https://github.com/Omnibus-Type/Archivo' },
];
