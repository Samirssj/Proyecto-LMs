package com.openlms.infrastructure.persistence;

import com.openlms.domain.model.Archivo;
import com.openlms.domain.model.ArchivoContenido;
import org.springframework.stereotype.Repository;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;

/**
 * DAO Transaccional para el Almacenamiento Híbrido de Archivos Binarios (BYTEA + Caché Local).
 * Cumple la regla crítica ACID: invoca public.guardar_archivo_binario_atomico dentro de una transacción
 * usando ps.setBytes(10, bytes) sin convertir a Base64.
 */
@Repository
public class ArchivoDAO {

    private final DatabaseConfig databaseConfig;

    public ArchivoDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public Archivo guardarArchivoBinarioAtomico(
            UUID usuarioId,
            String titulo,
            String descripcion,
            String tipo,
            String tipoEntidad,
            String nombreOriginal,
            String nombreUnico,
            boolean enDiscoLocal,
            byte[] bytes,
            String mimeType
    ) throws SQLException {
        String sql = "SELECT * FROM public.guardar_archivo_binario_atomico(" +
                "?::uuid, ?::varchar, ?::text, ?::varchar, ?::public.archivo_entidad_enum, " +
                "?::varchar, ?::varchar, ?::text, ?::boolean, ?::bytea, ?::varchar)";

        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, usuarioId);
            ps.setString(2, titulo);
            ps.setString(3, descripcion);
            ps.setString(4, tipo);
            ps.setString(5, tipoEntidad);
            ps.setString(6, nombreOriginal);
            ps.setString(7, nombreUnico);
            ps.setString(8, "uploads/" + nombreUnico);
            ps.setBoolean(9, enDiscoLocal);
            ps.setBytes(10, bytes); // Columna BYTEA pura, SIN convertir a Base64
            ps.setString(11, mimeType);

            try (ResultSet rs = ps.executeQuery()) {
                UUID generatedId = null;
                if (rs.next()) {
                    Object firstCol = rs.getObject(1);
                    if (firstCol instanceof UUID u) {
                        generatedId = u;
                    } else if (firstCol != null) {
                        try {
                            generatedId = UUID.fromString(firstCol.toString());
                        } catch (IllegalArgumentException ignored) {
                            generatedId = UUID.randomUUID();
                        }
                    }
                }
                if (generatedId == null) {
                    generatedId = UUID.randomUUID();
                }
                return new Archivo(
                        generatedId,
                        usuarioId,
                        titulo,
                        descripcion,
                        tipo,
                        tipoEntidad,
                        nombreOriginal,
                        nombreUnico,
                        "uploads/" + nombreUnico,
                        enDiscoLocal,
                        true
                );
            }
        }
    }

    public Optional<ArchivoContenido> obtenerArchivoBinario(UUID archivoId, String nombreUnico) throws SQLException {
        String sql = "SELECT * FROM public.obtener_archivo_binario(?::uuid, ?::varchar)";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, archivoId);
            ps.setString(2, nombreUnico);

            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    UUID id = (UUID) rs.getObject("archivo_id");
                    String unico = rs.getString("nombre_unico");
                    byte[] datosBinarios = rs.getBytes("datos_binarios");
                    String mimeType = rs.getString("mime_type");
                    long tamano = rs.getLong("tamano_bytes");
                    return Optional.of(new ArchivoContenido(id, unico, datosBinarios, mimeType, tamano, null));
                }
            }
        }
        return Optional.empty();
    }
}

