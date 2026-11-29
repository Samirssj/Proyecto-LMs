package com.openlms.presentation.controller;

import com.openlms.application.service.StorageService;
import com.openlms.domain.model.Archivo;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Controlador de Subida Híbrida de Imágenes y Archivos Binarios (/subir-archivo y /api/v1/archivos/subir).
 * Recibe multipart/form-data con el campo `archivo_imagen`, escribe caché local en `uploads/`
 * y persiste atómicamente en `public.archivos` + `public.archivo_contenido` (BYTEA).
 */
@RestController
public class SubirArchivoController {

    private final StorageService storageService;

    public SubirArchivoController(StorageService storageService) {
        this.storageService = storageService;
    }

    @PostMapping(
            value = {"/subir-archivo", "/api/v1/archivos/subir"},
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    public ResponseEntity<Map<String, Object>> subirArchivo(
            @RequestParam("archivo_imagen") MultipartFile archivoImagen,
            @RequestParam(value = "usuario_id", required = false) String usuarioIdStr,
            @RequestParam(value = "titulo", defaultValue = "Recurso OpenLMS") String titulo,
            @RequestParam(value = "descripcion", defaultValue = "") String descripcion,
            @RequestParam(value = "tipo", defaultValue = "imagen") String tipo,
            @RequestParam(value = "tipo_entidad", defaultValue = "general") String tipoEntidad
    ) {
        try {
            byte[] bytes = archivoImagen.getInputStream().readAllBytes();
            UUID usuarioId = (usuarioIdStr != null && !usuarioIdStr.isBlank())
                    ? UUID.fromString(usuarioIdStr)
                    : null;

            Archivo creado = storageService.subirArchivoHibrido(
                    usuarioId,
                    titulo,
                    descripcion,
                    tipo,
                    tipoEntidad,
                    archivoImagen.getOriginalFilename(),
                    bytes,
                    archivoImagen.getContentType()
            );

            Map<String, Object> body = new LinkedHashMap<>();
            body.put("id", creado.getId());
            body.put("archivo_id", creado.getId());
            body.put("nombre_unico", creado.getNombreUnico());
            body.put("url_relativa", creado.getUrlRelativa());
            body.put("en_disco_local", creado.isEnDiscoLocal());
            body.put("tiene_contenido_binario", creado.isTieneContenidoBinario());
            return ResponseEntity.ok(body);
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body(Map.of("error", "Error en transacción atómica BYTEA: " + e.getMessage()));
        }
    }
}

