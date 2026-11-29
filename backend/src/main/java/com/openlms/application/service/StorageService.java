package com.openlms.application.service;

import com.openlms.domain.model.Archivo;
import com.openlms.domain.model.ArchivoContenido;
import com.openlms.infrastructure.persistence.ArchivoDAO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;

/**
 * Servicio de Almacenamiento Híbrido (Caché en Disco Local uploads/ + PostgreSQL 16 BYTEA Atómico).
 * Garantiza que ningún archivo binario se pierda aunque el sistema de archivos del contenedor sea efímero.
 */
@Service
public class StorageService {

    private final ArchivoDAO archivoDAO;
    private final Path uploadDirPath;

    public StorageService(
            ArchivoDAO archivoDAO,
            @Value("${openlms.storage.upload-dir:uploads}") String uploadDir
    ) {
        this.archivoDAO = archivoDAO;
        this.uploadDirPath = Paths.get(uploadDir).toAbsolutePath().normalize();
        try {
            Files.createDirectories(this.uploadDirPath);
        } catch (IOException ignored) {}
    }

    /**
     * Paso 1 a 3 del flujo obligatorio:
     * 1) Genera nombre_unico (UUID + extensión).
     * 2) Intenta guardar byte[] en uploads/ local (si falla, marca en_disco_local = false y continúa).
     * 3) Invoca public.guardar_archivo_binario_atomico con ps.setBytes(10, bytes).
     */
    public Archivo subirArchivoHibrido(
            UUID usuarioId,
            String titulo,
            String descripcion,
            String tipo,
            String tipoEntidad,
            String nombreOriginal,
            byte[] bytes,
            String mimeType
    ) throws SQLException {
        String ext = ".bin";
        if (nombreOriginal != null && nombreOriginal.contains(".")) {
            ext = nombreOriginal.substring(nombreOriginal.lastIndexOf(".")).toLowerCase();
        }
        String nombreUnico = UUID.randomUUID() + ext;

        boolean enDiscoLocal = false;
        try {
            Files.createDirectories(this.uploadDirPath);
            Path targetPath = this.uploadDirPath.resolve(nombreUnico);
            Files.write(targetPath, bytes);
            enDiscoLocal = true;
        } catch (Exception diskEx) {
            // Si el disco local no está disponible o falla por permisos, continúa con los bytes en memoria
            enDiscoLocal = false;
        }

        return archivoDAO.guardarArchivoBinarioAtomico(
                usuarioId,
                titulo != null && !titulo.isBlank() ? titulo : nombreOriginal,
                descripcion != null ? descripcion : "",
                tipo != null ? tipo : "imagen",
                tipoEntidad != null ? tipoEntidad : "general",
                nombreOriginal != null ? nombreOriginal : nombreUnico,
                nombreUnico,
                enDiscoLocal,
                bytes,
                mimeType != null ? mimeType : "application/octet-stream"
        );
    }

    /**
     * Paso 4 del flujo obligatorio (Descarga con Fallback Automático):
     * 1) Si se solicita por nombre_unico y existe en uploads/, devuelve inmediatamente (Cache Hit).
     * 2) Si no está en disco, consulta public.obtener_archivo_binario en Supabase PostgreSQL,
     *    reconstruye la copia en uploads/ y entrega los bytes.
     */
    public Optional<ArchivoContenido> recuperarArchivoConFallback(UUID archivoId, String nombreUnico) throws SQLException {
        if (nombreUnico != null && !nombreUnico.isBlank()) {
            Path localFile = this.uploadDirPath.resolve(nombreUnico).normalize();
            if (localFile.startsWith(this.uploadDirPath) && Files.exists(localFile)) {
                try {
                    byte[] diskBytes = Files.readAllBytes(localFile);
                    String contentType = Files.probeContentType(localFile);
                    return Optional.of(new ArchivoContenido(
                            archivoId,
                            nombreUnico,
                            diskBytes,
                            contentType != null ? contentType : "image/png",
                            diskBytes.length,
                            null
                    ));
                } catch (IOException ignored) {}
            }
        }

        Optional<ArchivoContenido> fromDb = archivoDAO.obtenerArchivoBinario(archivoId, nombreUnico);
        if (fromDb.isPresent()) {
            ArchivoContenido contenido = fromDb.get();
            if (contenido.getNombreUnico() != null && contenido.getDatosBinarios() != null) {
                try {
                    Files.createDirectories(this.uploadDirPath);
                    Path target = this.uploadDirPath.resolve(contenido.getNombreUnico()).normalize();
                    if (target.startsWith(this.uploadDirPath)) {
                        Files.write(target, contenido.getDatosBinarios());
                    }
                } catch (IOException ignored) {}
            }
        }
        return fromDb;
    }
}

