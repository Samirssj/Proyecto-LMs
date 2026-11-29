package com.openlms.domain.model;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * Entidad de dominio POO para una Lección Polimórfica ('video', 'presentation', 'article') en public.lessons.
 * Incluye el interruptor de Previsualización Libre (isFreePreview — RN04, RF09).
 */
public class Lesson {
    private UUID id;
    private UUID sectionId;
    private String title;
    private String lessonType; // 'video', 'presentation', 'article'
    private String contentUrl;
    private UUID recursoArchivoId;
    private String contentMarkdown;
    private String imageUrlsJson;
    private int durationSeconds;
    private boolean isFreePreview;
    private int sortOrder;
    private OffsetDateTime createdAt;
    private OffsetDateTime updatedAt;

    public Lesson() {}

    public Lesson(UUID id, UUID sectionId, String title, String lessonType, String contentUrl,
                  UUID recursoArchivoId, String contentMarkdown, String imageUrlsJson,
                  int durationSeconds, boolean isFreePreview, int sortOrder) {
        this.id = id;
        this.sectionId = sectionId;
        this.title = title;
        this.lessonType = lessonType;
        this.contentUrl = contentUrl;
        this.recursoArchivoId = recursoArchivoId;
        this.contentMarkdown = contentMarkdown;
        this.imageUrlsJson = imageUrlsJson != null ? imageUrlsJson : "[]";
        this.durationSeconds = durationSeconds;
        this.isFreePreview = isFreePreview;
        this.sortOrder = sortOrder;
        this.createdAt = OffsetDateTime.now();
        this.updatedAt = OffsetDateTime.now();
    }

    /**
     * Habilita o deshabilita el modo Demo Público / Preview Libre (RN04, RF09).
     */
    public void markAsFreePreview(boolean freePreview) {
        this.isFreePreview = freePreview;
        this.updatedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getSectionId() { return sectionId; }
    public void setSectionId(UUID sectionId) { this.sectionId = sectionId; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getLessonType() { return lessonType; }
    public void setLessonType(String lessonType) { this.lessonType = lessonType; }
    public String getContentUrl() { return contentUrl; }
    public void setContentUrl(String contentUrl) { this.contentUrl = contentUrl; }
    public UUID getRecursoArchivoId() { return recursoArchivoId; }
    public void setRecursoArchivoId(UUID recursoArchivoId) { this.recursoArchivoId = recursoArchivoId; }
    public String getContentMarkdown() { return contentMarkdown; }
    public void setContentMarkdown(String contentMarkdown) { this.contentMarkdown = contentMarkdown; }
    public String getImageUrlsJson() { return imageUrlsJson; }
    public void setImageUrlsJson(String imageUrlsJson) { this.imageUrlsJson = imageUrlsJson; }
    public int getDurationSeconds() { return durationSeconds; }
    public void setDurationSeconds(int durationSeconds) { this.durationSeconds = durationSeconds; }
    public boolean isFreePreview() { return isFreePreview; }
    public void setFreePreview(boolean freePreview) { isFreePreview = freePreview; }
    public int getSortOrder() { return sortOrder; }
    public void setSortOrder(int sortOrder) { this.sortOrder = sortOrder; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}

