package com.openlms.domain.model;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * Entidad de dominio POO para Metadatos de Archivos Híbridos (public.archivos).
 */
public class Archivo {
    private UUID id;
    private UUID usuarioId;
    private String titulo;
    private String descripcion;
    private String tipo;
    private String tipoEntidad;
    private String nombreOriginal;
    private String nombreUnico;
    private String urlRelativa;
    private boolean enDiscoLocal;
    private boolean tieneContenidoBinario;
    private OffsetDateTime createdAt;
    private OffsetDateTime updatedAt;

    public Archivo() {}

    public Archivo(UUID id, UUID usuarioId, String titulo, String descripcion, String tipo,
                   String tipoEntidad, String nombreOriginal, String nombreUnico,
                   String urlRelativa, boolean enDiscoLocal, boolean tieneContenidoBinario) {
        this.id = id;
        this.usuarioId = usuarioId;
        this.titulo = titulo;
        this.descripcion = descripcion;
        this.tipo = tipo;
        this.tipoEntidad = tipoEntidad;
        this.nombreOriginal = nombreOriginal;
        this.nombreUnico = nombreUnico;
        this.urlRelativa = urlRelativa;
        this.enDiscoLocal = enDiscoLocal;
        this.tieneContenidoBinario = tieneContenidoBinario;
        this.createdAt = OffsetDateTime.now();
        this.updatedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getUsuarioId() { return usuarioId; }
    public void setUsuarioId(UUID usuarioId) { this.usuarioId = usuarioId; }
    public String getTitulo() { return titulo; }
    public void setTitulo(String titulo) { this.titulo = titulo; }
    public String getDescripcion() { return descripcion; }
    public void setDescripcion(String descripcion) { this.descripcion = descripcion; }
    public String getTipo() { return tipo; }
    public void setTipo(String tipo) { this.tipo = tipo; }
    public String getTipoEntidad() { return tipoEntidad; }
    public void setTipoEntidad(String tipoEntidad) { this.tipoEntidad = tipoEntidad; }
    public String getNombreOriginal() { return nombreOriginal; }
    public void setNombreOriginal(String nombreOriginal) { this.nombreOriginal = nombreOriginal; }
    public String getNombreUnico() { return nombreUnico; }
    public void setNombreUnico(String nombreUnico) { this.nombreUnico = nombreUnico; }
    public String getUrlRelativa() { return urlRelativa; }
    public void setUrlRelativa(String urlRelativa) { this.urlRelativa = urlRelativa; }
    public boolean isEnDiscoLocal() { return enDiscoLocal; }
    public void setEnDiscoLocal(boolean enDiscoLocal) { this.enDiscoLocal = enDiscoLocal; }
    public boolean isTieneContenidoBinario() { return tieneContenidoBinario; }
    public void setTieneContenidoBinario(boolean tieneContenidoBinario) { this.tieneContenidoBinario = tieneContenidoBinario; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}

