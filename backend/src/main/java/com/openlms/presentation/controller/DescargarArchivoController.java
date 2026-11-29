package com.openlms.presentation.controller;

import com.openlms.application.service.StorageService;
import com.openlms.domain.model.ArchivoContenido;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Optional;
import java.util.UUID;

/**
 * Controlador de Descarga y Visualización con Fallback Automático (/descargar-archivo).
 * Sirve desde la caché local `uploads/` (Cache Hit) o recupera el BYTEA desde `public.archivo_contenido`
 * reconstruyendo la caché local.
 */
@RestController
public class DescargarArchivoController {

    private final StorageService storageService;

    public DescargarArchivoController(StorageService storageService) {
        this.storageService = storageService;
    }

    @GetMapping({"/descargar-archivo", "/api/v1/archivos/descargar"})
    public ResponseEntity<byte[]> descargarArchivo(
            @RequestParam(value = "id", required = false) String idStr,
            @RequestParam(value = "nombre", required = false) String nombreUnico
    ) {
        try {
            UUID archivoId = (idStr != null && !idStr.isBlank()) ? UUID.fromString(idStr) : null;
            Optional<ArchivoContenido> opt = storageService.recuperarArchivoConFallback(archivoId, nombreUnico);
            if (opt.isEmpty() || opt.get().getDatosBinarios() == null) {
                return ResponseEntity.notFound().build();
            }

            ArchivoContenido contenido = opt.get();
            String mime = contenido.getMimeType() != null ? contenido.getMimeType() : "application/octet-stream";

            return ResponseEntity.ok()
                    .header(HttpHeaders.CACHE_CONTROL, "public, max-age=86400")
                    .contentType(MediaType.parseMediaType(mime))
                    .body(contenido.getDatosBinarios());
        } catch (Exception e) {
            return ResponseEntity.internalServerError().build();
        }
    }
}

