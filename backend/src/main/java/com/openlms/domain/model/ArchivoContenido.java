package com.openlms.domain.model;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * Entidad de dominio POO para el Contenido Binario BYTEA (public.archivo_contenido).
 */
public class ArchivoContenido {
    private UUID archivoId;
    private String nombreUnico;
    private byte[] datosBinarios;
    private String mimeType;
    private long tamanoBytes;
    private String sha256Hash;
    private OffsetDateTime createdAt;

    public ArchivoContenido() {}

    public ArchivoContenido(UUID archivoId, String nombreUnico, byte[] datosBinarios,
                            String mimeType, long tamanoBytes, String sha256Hash) {
        this.archivoId = archivoId;
        this.nombreUnico = nombreUnico;
        this.datosBinarios = datosBinarios;
        this.mimeType = mimeType;
        this.tamanoBytes = tamanoBytes;
        this.sha256Hash = sha256Hash;
        this.createdAt = OffsetDateTime.now();
    }

    public UUID getArchivoId() { return archivoId; }
    public void setArchivoId(UUID archivoId) { this.archivoId = archivoId; }
    public String getNombreUnico() { return nombreUnico; }
    public void setNombreUnico(String nombreUnico) { this.nombreUnico = nombreUnico; }
    public byte[] getDatosBinarios() { return datosBinarios; }
    public void setDatosBinarios(byte[] datosBinarios) { this.datosBinarios = datosBinarios; }
    public String getMimeType() { return mimeType; }
    public void setMimeType(String mimeType) { this.mimeType = mimeType; }
    public long getTamanoBytes() { return tamanoBytes; }
    public void setTamanoBytes(long tamanoBytes) { this.tamanoBytes = tamanoBytes; }
    public String getSha256Hash() { return sha256Hash; }
    public void setSha256Hash(String sha256Hash) { this.sha256Hash = sha256Hash; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
}

