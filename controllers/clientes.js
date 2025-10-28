import moment from "moment";
import connection from "../database/db.js";
import express from 'express';


// Función para guardar un cliente en la base de datos (con chequeo de duplicados)
const saveClientes = (req, res) => {
  let { 
    nomclie, domclie, locclie, telclie, 
    sitclie, cuiclie, maiclie, obsclie,
    force
  } = req.body;

  if (!nomclie || !domclie || !locclie) {
    return res.status(400).send("Faltan datos obligatorios.");
  }

  // Helpers locales (solo para esta función)
  const lowerWords = ["de","del","la","las","el","los","y","o","u","en","por","para","a","al","con"];
  const titleCase = (s) => {
    if (typeof s !== 'string') return s;
    const cleaned = s.trim().replace(/\s+/g, ' ');
    return cleaned.toLowerCase().split(' ')
      .map((w,i)=> (i===0 || !lowerWords.includes(w)) ? w.charAt(0).toUpperCase()+w.slice(1) : w)
      .join(' ');
  };
  const normName = (s) => (s || '').trim().toLowerCase(); // comparación case-insensitive

  // Capitalización solicitada
  nomclie = titleCase(nomclie);
  domclie  = titleCase(domclie);
  locclie  = titleCase(locclie);

  const clienteData = { nomclie, domclie, locclie, telclie, sitclie, cuiclie, maiclie, obsclie };

  // --- Chequeo de duplicados (nombre: igual ignorando may/min; CUIT: exacto si viene) ---
  const nombreNorm = normName(nomclie);
  const sqlNombre = `
    SELECT numclie AS id, nomclie, cuiclie, locclie
    FROM clientes
    WHERE TRIM(LOWER(nomclie)) = ?
    LIMIT 10
  `;
  const doCuit = !!(cuiclie && String(cuiclie).trim());

  connection.query(sqlNombre, [nombreNorm], (e1, r1) => {
    if (e1) { console.error(e1); return res.status(500).send("Error en el servidor"); }

    const continuarConResultadoNombre = (rCuit) => {
      const nombreDuplicado = r1.length > 0;
      const cuitDuplicado   = doCuit ? (rCuit.length > 0) : false;
      const matches = doCuit ? [...r1, ...rCuit] : r1;

      if ((nombreDuplicado || cuitDuplicado) && String(force) !== "true") {
        // Re-render de la vista con el modal de advertencia (sin guardar)
        connection.query('SELECT * FROM clientes', (errorClientes, resultsClientes) => {
          if (errorClientes) return res.status(500).send('Error en el servidor');
          connection.query('SELECT sitiva FROM situacioniva', (errorIVA, resultsIVA) => {
            if (errorIVA) return res.status(500).send('Error en el servidor');

            return res.render('clientes.ejs', {
              clientes: resultsClientes,
              situacionesIVA: resultsIVA,
              showDup: true,
              dupNombre: nombreDuplicado,
              dupCuit: cuitDuplicado,
              matches,
              original: clienteData,      // datos que quiso guardar
              rutaGuardar: '/saveClientes' // "Continuar" reintenta a esta ruta
            });
          });
        });
        return;
      }

      // Guardar normalmente (manteniendo tu redirect original)
      connection.query('INSERT INTO clientes SET ?', clienteData, (error) => {
        if (error) {
          console.error("Error al guardar el cliente:", error);
          return res.status(500).send("Error al guardar el cliente");
        }
        return res.redirect(`/depositos?openModal=true`);
      });
    };

    if (!doCuit) {
      // Solo chequeo de nombre
      return continuarConResultadoNombre([]);
    }

    // Chequeo de CUIT exacto (si vino cargado)
    const sqlCuit = `
      SELECT numclie AS id, nomclie, cuiclie, locclie
      FROM clientes
      WHERE cuiclie = ?
      LIMIT 10
    `;
    connection.query(sqlCuit, [cuiclie], (e2, r2) => {
      if (e2) { console.error(e2); return res.status(500).send("Error en el servidor"); }
      return continuarConResultadoNombre(r2);
    });
  });
};




// Función para guardar un cliente en la base de datos
// --- helpers locales (solo para esta función) ---
const lowerWords = ["de","del","la","las","el","los","y","o","u","en","por","para","a","al","con"];

function titleCase(s) {
  if (typeof s !== "string") return s;
  const cleaned = s.trim().replace(/\s+/g, " ");
  return cleaned.toLowerCase().split(" ")
    .map((w,i)=> (i===0 || !lowerWords.includes(w)) ? w.charAt(0).toUpperCase()+w.slice(1) : w)
    .join(" ");
}
function normName(s){ return (s || "").trim().toLowerCase(); } // case-insensitive + trim

// POST /saveClientes-2
const saveClientes2 = (req, res) => {
  let { nomclie, domclie, locclie, telclie, sitclie, cuiclie, maiclie, obsclie, force } = req.body;

  if (!nomclie || !domclie || !locclie) {
    return res.status(400).send("Faltan datos obligatorios.");
  }

  // Capitalización solicitada
  nomclie = titleCase(nomclie);
  domclie  = titleCase(domclie);
  locclie  = titleCase(locclie);

  const clienteData = { nomclie, domclie, locclie, telclie, sitclie, cuiclie, maiclie, obsclie };

  // --- chequeo de duplicados (nombre = igual sin importar mayúsculas/minúsculas; CUIT = exacto si viene) ---
  const nombreNorm = normName(nomclie);
  const sqlNombre = `
    SELECT numclie AS id, nomclie, cuiclie, locclie
    FROM clientes
    WHERE TRIM(LOWER(nomclie)) = ?
    LIMIT 10
  `;
  const doCuit = !!(cuiclie && String(cuiclie).trim());

  connection.query(sqlNombre, [nombreNorm], (e1, r1) => {
    if (e1) { console.error(e1); return res.status(500).send("Error en el servidor"); }

    const continuarConResultadoNombre = (rCuit) => {
      const nombreDuplicado = r1.length > 0;
      const cuitDuplicado   = doCuit ? (rCuit.length > 0) : false;
      const matches = doCuit ? [...r1, ...rCuit] : r1;

      if ((nombreDuplicado || cuitDuplicado) && String(force) !== "true") {
        // Volvemos a la vista con el modal de advertencia (sin guardar)
        connection.query('SELECT * FROM clientes', (errorClientes, resultsClientes) => {
          if (errorClientes) return res.status(500).send('Error en el servidor');
          connection.query('SELECT sitiva FROM situacioniva', (errorIVA, resultsIVA) => {
            if (errorIVA) return res.status(500).send('Error en el servidor');

            return res.render('clientes.ejs', {
              clientes: resultsClientes,
              situacionesIVA: resultsIVA,
              showDup: true,
              dupNombre: nombreDuplicado,
              dupCuit: cuitDuplicado,
              matches,
              original: clienteData,     // valores que intentaste guardar
              rutaGuardar: '/saveClientes-2' // para el botón "Continuar"
            });
          });
        });
        return;
      }

      // Guardar normalmente
      connection.query('INSERT INTO clientes SET ?', clienteData, (error) => {
        if (error) {
          console.error("Error al guardar el cliente:", error);
          return res.status(500).send("Error al guardar el cliente");
        }
        return res.redirect('/clientes');
      });
    };

    if (!doCuit) {
      // Solo chequeo de nombre
      return continuarConResultadoNombre([]);
    }

    // Chequeo de CUIT exacto (si vino cargado)
    const sqlCuit = `
      SELECT numclie AS id, nomclie, cuiclie, locclie
      FROM clientes
      WHERE cuiclie = ?
      LIMIT 10
    `;
    connection.query(sqlCuit, [cuiclie], (e2, r2) => {
      if (e2) { console.error(e2); return res.status(500).send("Error en el servidor"); }
      return continuarConResultadoNombre(r2);
    });
  });
};



const updateCliente = (req, res) => {
  const id = req.body.id;
  const nombre = req.body.nomclie;
  const domicilio = req.body.domclie; 
  const localidad = req.body.locclie;
  const telclie = req.body.telclie;
  const maiclie = req.body.maiclie;
  const sitclie = req.body.sitclie;
  const cuiclie = req.body.cuiclie;
  const obsclie = req.body.obsclie;

  // Palabras que no se capitalizan salvo si son la primera
  const lowerWords = ["de", "del", "la", "las", "el", "los", "y", "o", "u", "en", "por", "para", "a", "al", "con"];

  const titleCase = (str) => {
    if (typeof str !== "string") return str;
    // Normaliza espacios
    const cleaned = str.trim().replace(/\s+/g, " ");
    return cleaned
      .toLowerCase()
      .split(" ")
      .map((word, idx) => {
        if (idx === 0 || !lowerWords.includes(word)) {
          return word.charAt(0).toUpperCase() + word.slice(1);
        }
        return word;
      })
      .join(" ");
  };

  const clienteData = {
    nomclie: titleCase(nombre),
    domclie: titleCase(domicilio),
    locclie: titleCase(localidad),
    telclie,
    maiclie,
    sitclie,
    cuiclie,
    obsclie
  };

  connection.query('UPDATE clientes SET ? WHERE numclie = ?', [clienteData, id], (error, results) => {
    if (error) {
      console.log(error);
    } else {
      res.redirect('/clientes');
    }
  });
};



const eliminarCliente = (req, res)=>{
    const id = req.body.id;
    connection.query('DELETE FROM clientes WHERE numclie = ?', [id], (error, results)=>{
        
        if(error){
            throw error;
        }else{
            res.redirect('/clientes');
        }
 
        });
 };
export default {
    saveClientes,
    saveClientes2,
    updateCliente,
    eliminarCliente,
 };