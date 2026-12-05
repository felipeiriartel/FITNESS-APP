// Tabla chilena de Comidia: valores APROXIMADOS por 100 g (o 100 ml), a partir de tablas de
// composición de alimentos chilenas e internacionales, con medidas caseras en gramos.
// Sirven para registrar rápido; no reemplazan la etiqueta nutricional de un producto.
// Formato: [nombre, kcal, proteína g, carbohidratos g, grasas g, [[medida, gramos], ...], unidad]
const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export { sinTildes };

export const FUENTE_CL = 'Tabla chilena de Comidia (valores aproximados)';

export const ALIMENTOS_CL = [
  ['Marraqueta', 267, 8.5, 56, 1, [['unidad', 100]]],
  ['Hallulla', 300, 8, 55, 5, [['unidad', 90]]],
  ['Pan de molde integral', 250, 10, 43, 3.5, [['rebanada', 28]]],
  ['Tortilla de trigo (wrap)', 300, 8, 50, 7, [['unidad', 45]]],
  ['Palta', 160, 2, 8.5, 15, [['cucharada', 15], ['unidad', 140]]],
  ['Huevo', 143, 12.6, 0.7, 9.5, [['unidad', 55]]],
  ['Huevo revuelto (con aceite)', 185, 12, 1.5, 14.5, [['huevo', 60]]],
  ['Queso gauda', 356, 25, 2.2, 27, [['lámina', 15]]],
  ['Quesillo', 150, 13, 3, 9, [['rebanada', 30]]],
  ['Jamón de pavo', 110, 18, 2, 3, [['lámina', 15]]],
  ['Jamón de cerdo', 145, 17, 2, 7.5, [['lámina', 15]]],
  ['Mantequilla', 717, 0.9, 0.1, 81, [['cucharadita', 5]]],
  ['Manjar', 315, 7, 55, 7.5, [['cucharada', 20], ['cucharadita', 7]]],
  ['Mermelada', 250, 0.4, 62, 0, [['cucharada', 20]]],
  ['Leche entera', 61, 3.2, 4.7, 3.3, [['taza', 200], ['vaso', 200]], 'ml'],
  ['Leche descremada', 35, 3.4, 5, 0.1, [['taza', 200], ['vaso', 200]], 'ml'],
  ['Yogur natural', 61, 3.5, 4.7, 3.3, [['pote', 155]]],
  ['Yogur batido con sabor', 90, 3.2, 14, 2.4, [['pote', 125]]],
  ['Avena', 375, 13, 60, 7, [['cucharada', 10], ['taza', 90]]],
  ['Granola', 450, 10, 64, 17, [['cucharada', 10], ['½ taza', 55]]],
  ['Arroz graneado', 150, 2.8, 29, 2.5, [['cucharada', 15], ['taza', 160], ['plato', 200]]],
  ['Fideos cocidos', 158, 5.8, 31, 0.9, [['taza', 140], ['plato', 220]]],
  ['Quínoa cocida', 120, 4.4, 21, 1.9, [['taza', 185]]],
  ['Papa cocida', 87, 1.9, 20, 0.1, [['unidad', 150]]],
  ['Puré de papas', 105, 2, 15, 4.2, [['cucharada', 25], ['plato', 200]]],
  ['Papas fritas', 312, 3.4, 41, 15, [['porción', 120]]],
  ['Porotos cocidos', 120, 8, 21, 0.5, [['taza', 170]]],
  ['Porotos con riendas', 150, 7, 22, 3, [['plato', 350]]],
  ['Lentejas cocidas', 116, 9, 20, 0.4, [['taza', 200], ['plato', 300]]],
  ['Garbanzos cocidos', 164, 8.9, 27, 2.6, [['taza', 165]]],
  ['Charquicán', 95, 5, 10, 3.5, [['plato', 350]]],
  ['Cazuela de vacuno', 75, 6, 6, 3, [['plato', 450]]],
  ['Cazuela de ave', 65, 6, 6, 2, [['plato', 450]]],
  ['Pastel de choclo', 170, 8, 17, 8, [['porción', 350]]],
  ['Humita', 160, 3.5, 25, 5.5, [['unidad', 200]]],
  ['Empanada de pino (horno)', 280, 11, 28, 14, [['unidad', 250]]],
  ['Empanada de queso (frita)', 330, 10, 30, 19, [['unidad', 130]]],
  ['Sopaipilla', 300, 5, 38, 14, [['unidad', 50]]],
  ['Completo italiano', 240, 7, 22, 14, [['unidad', 230]]],
  ['Churrasco italiano', 230, 12, 20, 11, [['unidad', 300]]],
  ['Vienesa', 260, 11, 3, 23, [['unidad', 45]]],
  ['Pechuga de pollo a la plancha', 165, 31, 0, 3.6, [['filete', 150]]],
  ['Trutro de pollo asado', 215, 27, 0, 11.5, [['unidad', 150]]],
  ['Bistec a la plancha', 190, 29, 0, 8, [['porción', 150]]],
  ['Carne molida', 220, 26, 0, 12, [['porción', 120]]],
  ['Lomo de cerdo', 200, 28, 0, 9.5, [['porción', 150]]],
  ['Longaniza', 340, 14, 2, 31, [['unidad', 80]]],
  ['Merluza al vapor', 90, 18, 0, 1.6, [['filete', 150]]],
  ['Merluza frita', 200, 16, 9, 11, [['filete', 150]]],
  ['Salmón', 208, 20, 0, 13, [['porción', 150]]],
  ['Atún en agua', 116, 26, 0, 1, [['lata', 120]]],
  ['Sushi (pieza)', 180, 5, 24, 7, [['pieza', 30]]],
  ['Pizza', 270, 11, 33, 10, [['trozo', 110]]],
  ['Tomate', 18, 0.9, 3.9, 0.2, [['unidad', 120]]],
  ['Ensalada chilena', 60, 1, 4.5, 4.5, [['plato', 150]]],
  ['Lechuga', 15, 1.4, 2.9, 0.2, [['taza', 50]]],
  ['Choclo', 86, 3.3, 19, 1.4, [['taza', 150]]],
  ['Porotos verdes', 31, 1.8, 7, 0.2, [['taza', 125]]],
  ['Plátano', 89, 1.1, 23, 0.3, [['unidad', 120]]],
  ['Manzana', 52, 0.3, 14, 0.2, [['unidad', 150]]],
  ['Naranja', 47, 0.9, 12, 0.1, [['unidad', 180]]],
  ['Frutillas', 32, 0.7, 7.7, 0.3, [['taza', 150]]],
  ['Uvas', 69, 0.7, 18, 0.2, [['taza', 150]]],
  ['Mote con huesillo', 110, 1, 27, 0.2, [['vaso', 300]], 'ml'],
  ['Kuchen', 300, 4.5, 42, 13, [['trozo', 100]]],
  ['Calzones rotos', 420, 6, 50, 22, [['unidad', 40]]],
  ['Alfajor', 440, 5, 65, 18, [['unidad', 50]]],
  ['Chocolate de leche', 535, 7.6, 59, 30, [['cuadrito', 6], ['barrita', 30]]],
  ['Maní', 585, 26, 16, 49, [['puñado', 30]]],
  ['Nueces', 654, 15, 14, 65, [['puñado', 30]]],
  ['Aceite', 884, 0, 0, 100, [['cucharada', 13], ['cucharadita', 4.5]], 'ml'],
  ['Azúcar', 400, 0, 100, 0, [['cucharadita', 5]]],
  ['Mayonesa', 680, 1, 0.6, 75, [['cucharada', 14]]],
  ['Té', 1, 0, 0.3, 0, [['taza', 200]], 'ml'],
  ['Café con leche', 30, 1.7, 2.5, 1.4, [['taza', 200]], 'ml'],
  ['Bebida cola', 42, 0, 10.6, 0, [['vaso', 200], ['lata', 350]], 'ml'],
  ['Bebida zero', 0.3, 0, 0, 0, [['vaso', 200], ['lata', 350]], 'ml'],
  ['Jugo néctar', 50, 0.2, 12, 0, [['vaso', 200]], 'ml'],
  ['Cerveza', 43, 0.5, 3.6, 0, [['lata', 350], ['schop', 500]], 'ml'],
  ['Vino tinto', 85, 0.1, 2.6, 0, [['copa', 150]], 'ml'],
  ['Piscola', 76, 0, 9, 0, [['vaso', 300]], 'ml'],
  ['Proteína en polvo (whey)', 380, 75, 8, 5, [['medida', 30]]],
].map(([nombre, kcal, p, c, g, medidas, u]) => ({ nombre, kcal, p, c, g, medidas, u: u || 'g', fuente: FUENTE_CL }));

/** Hasta 6 alimentos cuyo nombre contiene la búsqueda; primero los que empiezan con ella. */
export function buscarChilena(q) {
  const n = sinTildes(q.trim());
  if (n.length < 2) return [];
  return ALIMENTOS_CL.filter((a) => sinTildes(a.nombre).includes(n))
    .sort((a, b) => sinTildes(b.nombre).startsWith(n) - sinTildes(a.nombre).startsWith(n))
    .slice(0, 6);
}
