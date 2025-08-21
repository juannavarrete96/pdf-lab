// Función para extraer personas que intervienen en el acto
function extractPersonasQueIntervienen(bloqueTexto) {
  // Buscar la sección de personas después del texto indicador
  const personasMatch = bloqueTexto.match(/PERSONAS\s+QUE\s+INTERVIENEN\s+EN\s+EL\s+ACTO.*?\n(.*?)(?=\n\s*SUPERINTENDENCIA|$)/is);
  
  if (!personasMatch) return { de: [], a: [] };
  
  const personasTexto = personasMatch[1];
  const lineas = personasTexto.split('\n').filter(linea => linea.trim());
  
  const personas = { de: [], a: [] };
  
  lineas.forEach(linea => {
    linea = linea.trim();
    if (!linea) return;
    
    // Buscar líneas que empiecen con "DE:" o "A:"
    const deMatch = linea.match(/^DE:\s*(.+)/i);
    const aMatch = linea.match(/^A:\s*(.+)/i);
    
    if (deMatch) {
      const persona = extractPersonaInfo(deMatch[1]);
      if (persona.name) personas.de.push(persona);
    } else if (aMatch) {
      const persona = extractPersonaInfo(aMatch[1]);
      if (persona.name) personas.a.push(persona);
    }
  });
  
  return personas;
}

function extractPersonaInfo(textoPersona) {
  // Limpiar texto
  textoPersona = textoPersona.replace(/\s+/g, ' ').trim();
  
  // Buscar CC# o NIT# seguido del número
  const ccMatch = textoPersona.match(/CC#\s*(\d+)/i);
  const nitMatch = textoPersona.match(/NIT#?\s*(\d+)/i);
  
  // Extraer nombre (todo antes del CC# o NIT#, o todo si no hay documento)
  let nombre = textoPersona;
  if (ccMatch || nitMatch) {
    // Tomar todo antes del primer CC# o NIT#
    const docIndex = Math.min(
      textoPersona.search(/CC#/i) !== -1 ? textoPersona.search(/CC#/i) : Infinity,
      textoPersona.search(/NIT#?/i) !== -1 ? textoPersona.search(/NIT#?/i) : Infinity
    );
    if (docIndex !== Infinity) {
      nombre = textoPersona.substring(0, docIndex);
    }
  }
  
  // Limpiar nombre y quitar elementos no deseados
  nombre = nombre
    .replace(/\s*X\s*$/, '') // Quitar X al final
    .replace(/\s*\d+%\s*$/, '') // Quitar porcentajes
    .trim();
  
  return {
    name: nombre || null,
    cc: ccMatch ? ccMatch[1] : null,
    nit: nitMatch ? nitMatch[1] : null
  };
}

function limpiarEspecificacion(especificacion) {
  if (!especificacion) return '';
  
  // Patrones a remover (contenido de encabezados y pie de página)
  const patronesARemover = [
    // Frase de inicio de página
    /La\s+validez\s+de\s+este\s+documento\s+podrá\s+verificarse\s+en\s+la\s+página\s+certificados\.supernotariado\.gov\.co/gi,
    
    // Título (flexible para cualquier ciudad)
    /OFICINA\s+DE\s+REGISTRO\s+DE\s+INSTRUMENTOS\s+PUBLICOS\s+DE\s+[A-ZÁÉÍÓÚÑÜ\s]+\s+CERTIFICADO\s+DE\s+TRADICION\s+MATRICULA\s+INMOBILIARIA/gi,
    
    // PIN
    /Certificado\s+generado\s+con\s+el\s+Pin\s+No:\s*\d+/gi,
    
    // Matrícula
    /Nro\s+Matrícula:\s*[\d-]+/gi,
    
    // Página y turno
    /Pagina\s+\d+\s+TURNO:\s*[\d-]+/gi,
    
    // Frase informativa (flexible para cualquier fecha/hora)
    /Impreso\s+el\s+\d{1,2}\s+de\s+[A-Za-z]+\s+de\s+\d{4}\s+a\s+las\s+\d{1,2}:\d{2}:\d{2}\s+[AP]M\s+"ESTE\s+CERTIFICADO\s+REFLEJA\s+LA\s+SITUACION\s+JURIDICA\s+DEL\s+INMUEBLE\s+HASTA\s+LA\s+FECHA\s+Y\s+HORA\s+DE\s+SU\s+EXPEDICION"\s+No\s+tiene\s+validez\s+sin\s+la\s+firma\s+del\s+registrador\s+en\s+la\s+ultima\s+página/gi
  ];
  
  // Aplicar todas las limpiezas
  let especificacionLimpia = especificacion;
  
  patronesARemover.forEach(patron => {
    especificacionLimpia = especificacionLimpia.replace(patron, '');
  });
  
  // Limpiar espacios excesivos y caracteres especiales
  especificacionLimpia = especificacionLimpia
    .replace(/\s+/g, ' ')  // Múltiples espacios a uno solo
    .replace(/^\s+|\s+$/g, '')  // Espacios al inicio y final
    .trim();
  
  return especificacionLimpia;
}

function parseAnotacionesRobust(extractedText) {
  // Dividir el texto en bloques por "ANOTACION:"
  const bloques = extractedText.split(/(?=ANOTACION:\s*Nro)/i);
  const anotaciones = [];
  
  bloques.forEach(bloque => {
    if (!bloque.includes('ANOTACION:')) return;
    
    try {
      // Extraer número
      const nroMatch = bloque.match(/ANOTACION:\s*Nro\s*(\d+)/i);
      if (!nroMatch) return;
      
      // Extraer fecha
      const fechaMatch = bloque.match(/Fecha:\s*([\d-]+)/i);
      
      // Extraer radicación
      const radicacionMatch = bloque.match(/Radicación:\s*([^\n]+)/i);
      
      // Extraer documento
      const docMatch = bloque.match(/Doc:\s*([^\n]+?)(?=\s*VALOR|$)/i);
      
      // Extraer valor
      const valorMatch = bloque.match(/VALOR\s*ACTO:\s*([^\n]*)/i);
      
      // Extraer especificación (desde ESPECIFICACION hasta PERSONAS QUE INTERVIENEN)
      const especificacionMatch = bloque.match(/ESPECIFICACION:\s*(.*?)(?=PERSONAS\s+QUE\s+INTERVIENEN|$)/is);

      const personasQueIntervienen = extractPersonasQueIntervienen(bloque);
      
      const anotacion = {
        nro: nroMatch[1].padStart(3, '0'),
        fecha: fechaMatch ? fechaMatch[1].trim() : '',
        radicacion: radicacionMatch ? radicacionMatch[1].trim() : '',
        doc: docMatch ? docMatch[1].trim() : '',
        valor_acto: valorMatch ? valorMatch[1].trim() : '$0',
        especificacion: especificacionMatch ? limpiarEspecificacion(especificacionMatch[1]) : '',
        personas_que_intervienen_en_el_acto: personasQueIntervienen
      };
      
      anotaciones.push(anotacion);
      
    } catch (error) {
      console.error('Error parseando anotación:', error);
    }
  });
  
  return anotaciones.sort((a, b) => a.nro - b.nro);
}

function extractPinNo(text) {
  const match = text.match(/Certificado\s+generado\s+con\s+el\s+Pin\s+No:\s*(\d+)/i);
  return match ? match[1] : null;
}

// Función para extraer título del certificado
function extractTitulo(text) {
  const match = text.match(/OFICINA\s+DE\s+REGISTRO\s+DE\s+INSTRUMENTOS\s+PUBLICOS\s+DE\s+([A-ZÁÉÍÓÚÑÜ\s]+?)(?:\s+CERTIFICADO|\s+ORIP|\s+SUPER)/i);
  return match ? `OFICINA DE REGISTRO DE INSTRUMENTOS PUBLICOS DE ${match[1].trim()} CERTIFICADO DE TRADICION MATRICULA INMOBILIARIA` : null;
}

// Función de uso en tu pipeline
function processPropertyDocument(extractedData) {
  if (['pdf-parse', 'tesseract-cli'].includes(extractedData.method) && extractedData.text_length > 1000) {
    const anotaciones = parseAnotacionesRobust(extractedData.extracted_text);
    
    return {
      parsed_data: {
        titulo: extractTitulo(extractedData.extracted_text),
        matricula: extractMatricula(extractedData.extracted_text),
        pin_no: extractPinNo(extractedData.extracted_text),
        direccion: extractDireccion(extractedData.extracted_text),
        anotaciones: anotaciones,
        total_anotaciones: anotaciones.length
      }
    };
  }
  
  return extractedData;
}

// Funciones auxiliares
function extractMatricula(text) {
  const match = text.match(/Nro\s*Matrícula:\s*([\d-]+)/i);
  return match ? match[1] : null;
}

function extractDireccion(text) {
  // Buscar la sección "DIRECCION DEL INMUEBLE"
  const direccionSection = text.match(/DIRECCION\s+DEL\s+INMUEBLE(.*?)(?=DETERMINACION\s+DEL\s+INMUEBLE|SUPERINTENDENCIA|$)/is);
  
  if (!direccionSection) return null;
  
  const seccionTexto = direccionSection[1];
  
  // Extraer tipo de predio
  const tipoPredioMatch = seccionTexto.match(/Tipo\s+Predio:\s*([^\n]+)/i);
  const tipoPredio = tipoPredioMatch ? tipoPredioMatch[1].trim() : null;
  
  // Buscar todas las direcciones numeradas y crear objeto con claves dinámicas
  const direcciones = {};
  const direccionMatches = seccionTexto.matchAll(/(\d+\))\s*([^\n]+)/g);
  
  for (const match of direccionMatches) {
    const numeroOriginal = match[1]; // "1)" o "2)" etc.
    const numero = numeroOriginal.replace(')', ''); // Extraer solo el número
    const direccion = match[2].trim();
    
    // Crear clave como "direccion_1", "direccion_2", etc.
    const clave = `direccion_${numero}`;
    direcciones[clave] = direccion;
  }
  
  // Si no se encontraron direcciones numeradas, retornar null
  if (Object.keys(direcciones).length === 0) return null;
  
  return {
    tipo_predio: tipoPredio,
    valor: direcciones
  };
}

module.exports = {
  processPropertyDocument
};