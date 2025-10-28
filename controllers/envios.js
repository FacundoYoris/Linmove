import moment from "moment";
import connection from "../database/db.js";
import generarHojaDeRutaPDF from '../helpers/generarHojaDeRutaPDF.js';

const saveEnvio = (req, res) => {
  const { idCamion, dniChofer, cargas, id_origen } = req.body;
  const usuario = req.session.userName;
  const isGestor = !!req.session.gestor;

  if (!idCamion || !dniChofer || !Array.isArray(cargas) || cargas.length === 0) {
    return res.status(400).json({ success: false, message: 'Datos incompletos' });
  }
  if (isGestor && !id_origen) {
    return res.status(400).json({ success: false, message: 'Falta id_origen para gestor' });
  }

  const queryDeposito = 'SELECT iddeposito FROM usuarios WHERE usuario = ?';
  connection.query(queryDeposito, [usuario], (errDep, resDep) => {
    if (errDep || resDep.length === 0) {
      return res.status(500).json({ success: false, message: 'Error al obtener origen' });
    }

    const idDepositoUsuario = resDep[0].iddeposito;
    const idOrigenElegido = isGestor ? id_origen : idDepositoUsuario;

    const continuar = () => {
      const queryChofer = 'SELECT nrochof FROM conductores WHERE dnichof = ?';
      connection.query(queryChofer, [dniChofer], (errCh, resCh) => {
        if (errCh || resCh.length === 0) {
          return res.status(500).json({ success: false, message: 'Error al obtener chofer' });
        }

        const nroChofer = resCh[0].nrochof;

        const insertRuta = `
          INSERT INTO hojaderuta (id_origen, id_destino, idchofer, fecha, idcamion)
          VALUES (?, ?, ?, NOW(), ?)
        `;
        const valoresRuta = [idOrigenElegido, 1, nroChofer, idCamion];

        connection.query(insertRuta, valoresRuta, (errIns, resIns) => {
          if (errIns) {
            return res.status(500).json({ success: false, message: 'Error al guardar hoja de ruta' });
          }

          const idHojaRuta = resIns.insertId;
          const insertCarga = 'INSERT INTO cargaporenvio (idenvio, idcarga) VALUES ?';
          const values = cargas.map(c => [idHojaRuta, c.id]);

          connection.query(insertCarga, [values], (errCP) => {
            if (errCP) {
              return res.status(500).json({ success: false, message: 'Error al asociar cargas' });
            }

            const queryActualizarEstado = 'UPDATE carga SET estado = 1 WHERE id IN (?)';
            const cargaIds = cargas.map(c => c.id);

            connection.query(queryActualizarEstado, [cargaIds], (errUp) => {
              if (errUp) {
                return res.status(500).json({ success: false, message: 'Error al actualizar cargas' });
              }
              return res.json({ success: true, idHojaRuta });
            });
          });
        });
      });
    };

    if (isGestor) {
      const qValDep = 'SELECT id FROM depositos WHERE id = ?';
      connection.query(qValDep, [idOrigenElegido], (errVal, resVal) => {
        if (errVal || resVal.length === 0) {
          return res.status(400).json({ success: false, message: 'id_origen inválido' });
        }
        continuar();
      });
    } else {
      continuar();
    }
  });
};


const saveEnvio2 = (req, res) => {
  // Debe venir autenticado porque usás sesión
  const userName = req.session.userName;
  if (!userName) {
    return res.status(401).json({ success: false, message: "Usuario no autenticado" });
  }

  // Datos del formulario (no mandamos 'id' desde el front)
  const {
    unidad,
    cantidad,
    clienteDestino,   // -> idcliente
    valor,
    clienteOrigen,    // -> idproveedor
    remito,
    observaciones,    // -> observacion
    id_origen         // -> ¡este es el depósito seleccionado en el <select>!
  } = req.body || {};

  // Validaciones mínimas
  if (!unidad || !cantidad || !clienteDestino || !clienteOrigen || !id_origen) {
    return res.status(400).json({ success: false, message: "Datos incompletos (origen/cliente/proveedor/unidad/cantidad)" });
  }

  // (Opcional pero recomendado) Validar que el depósito exista
  const qValDep = 'SELECT id FROM depositos WHERE id = ? LIMIT 1';
  connection.query(qValDep, [id_origen], (errVal, depRows) => {
    if (errVal) {
      console.error("Error validando depósito:", errVal);
      return res.status(500).json({ success: false, message: "Error validando origen" });
    }
    if (!depRows || depRows.length === 0) {
      return res.status(400).json({ success: false, message: "id_origen inválido" });
    }

    // Armamos el registro para la tabla 'carga'
    const cargaData = {
      unidad:          unidad,
      iddeposito:      id_origen,        // <-- USAR SIEMPRE el seleccionado
      cantidad:        cantidad,
      prioridad:       0,
      idcliente:       clienteDestino,
      valordeclarado:  valor,
      idproveedor:     clienteOrigen,
      fecha:           new Date(),
      remito:          remito,
      observacion:     observaciones || null,
      retiro:          1                 // <-- marcar como retiro
      // (estado lo cambia /guardarEnvio después, cuando asocies a la hoja)
    };

    // Insertar la carga
    connection.query('INSERT INTO carga SET ?', cargaData, (errIns, resIns) => {
      if (errIns) {
        console.error("Error al guardar carga:", errIns);
        return res.status(500).json({ success: false, message: "Error al guardar la carga" });
      }

      const newId = resIns.insertId;

      // Devolver la fila formateada para la tabla derecha
      const selectFila = `
        SELECT  c.id,
                cliD.nomclie AS cliente,
                cliO.nomclie AS proveedor,
                c.cantidad,
                c.unidad,
                c.remito,
                cliD.locclie AS localidad,
                c.valordeclarado AS valor,
                DATE_FORMAT(c.fecha, '%d/%m/%Y %H:%i') AS fecha
        FROM carga c
        JOIN clientes cliD ON cliD.numclie = c.idcliente
        JOIN clientes cliO ON cliO.numclie = c.idproveedor
        WHERE c.id = ? LIMIT 1
      `;
      connection.query(selectFila, [newId], (errSel, rowsSel) => {
        if (errSel) {
          console.error("Error al leer la carga insertada:", errSel);
          return res.status(500).json({ success: false, message: "Error al leer la carga insertada" });
        }
        if (!rowsSel || rowsSel.length === 0) {
          return res.status(500).json({ success: false, message: "No se encontró la carga insertada" });
        }
        return res.json({ success: true, carga: rowsSel[0] });
      });
    });
  });
};





const updateEnvio = (req, res) => {
  const { idHojaRuta, idCamion, dniChofer, cargasOriginales, cargasActuales } = req.body;

  if (!idHojaRuta || !idCamion || !dniChofer) {
    return res.status(400).send("Datos incompletos.");
  }

  const originales = cargasOriginales.map(Number);
  const actuales = cargasActuales.map(Number);

  const quitar = originales.filter(id => !actuales.includes(id));
  const agregar = actuales.filter(id => !originales.includes(id));

  console.log("Originales:", originales);
  console.log("Actuales:", actuales);
  console.log("Quitar:", quitar);
  console.log("Agregar:", agregar);

  // ✅ Buscar nrochof usando dniChofer
  connection.query('SELECT nrochof FROM conductores WHERE dnichof = ?', [dniChofer], (err, resultChofer) => {
    if (err || resultChofer.length === 0) {
      console.error("❌ Error obteniendo chofer:", err);
      return res.status(500).send("Error obteniendo chofer.");
    }

    const nroChofer = resultChofer[0].nrochof;

    // ✅ Actualizar chofer y camión en hojaderuta
    const updateEnvioQuery = 'UPDATE hojaderuta SET idchofer = ?, idcamion = ? WHERE id = ?';
    connection.query(updateEnvioQuery, [nroChofer, idCamion, idHojaRuta], err => {
      if (err) {
        console.error("❌ Error actualizando hoja de ruta:", err);
        return res.status(500).send("Error actualizando hoja de ruta.");
      }

      // ✅ Eliminar cargas quitadas
      if (quitar.length > 0) {
        connection.query('DELETE FROM cargaporenvio WHERE idenvio = ? AND idcarga IN (?)', [idHojaRuta, quitar]);
        connection.query('UPDATE carga SET estado = 0 WHERE id IN (?)', [quitar]);
      }

      // ✅ Agregar nuevas cargas (estadoEntregaAvda = NULL)
      if (agregar.length > 0) {
        const addValues = agregar.map(id => [idHojaRuta, id, null]);
        connection.query('INSERT INTO cargaporenvio (idenvio, idcarga, estadoEntregaAvda) VALUES ?', [addValues]);
        connection.query('UPDATE carga SET estado = 1 WHERE id IN (?)', [agregar]);
      }

      // ✅ Generar PDF actualizado
      generarHojaDeRutaPDF(idHojaRuta, res);
      
    });
  });
};

export default {
  saveEnvio,
  saveEnvio2,
  updateEnvio,
};
