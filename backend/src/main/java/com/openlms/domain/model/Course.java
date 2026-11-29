package com.openlms.domain.model;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Entidad de dominio POO que modela un Curso de OpenLMS (public.courses).
 * Aplica RN03 (visibilidad Borrador vs Publicado) y RN07 (área temática única).
 */
public class Course {
    private UUID id;
    private UUID instructorId;
    private UUID areaId;
    private String title;
    private String slug;
    private String description;
    private String thumbnailUrl;
    private UUID thumbnailArchivoId;
    private boolean isPublished;
    private int enrolledStudentsCount;
    private OffsetDateTime createdAt;
    private OffsetDateTime updatedAt;
    private List<Section> sections = new ArrayList<>();

    public Course() {
        this.isPublished = false; // RN03: Todo curso nuevo inicia en estado Borrador
    }

    public Course(UUID id, UUID instructorId, UUID areaId, String title, String slug,
                  String description, String thumbnailUrl, UUID thumbnailArchivoId, boolean isPublished) {
        this.id = id;
        this.instructorId = instructorId;
        this.areaId = areaId;
        this.title = title;
        this.slug = slug;
        this.description = description;
        this.thumbnailUrl = thumbnailUrl;
        this.thumbnailArchivoId = thumbnailArchivoId;
        this.isPublished = isPublished;
        this.createdAt = OffsetDateTime.now();
        this.updatedAt = OffsetDateTime.now();
    }

    /**
     * Agrega una nueva sección ordenada al curso.
     */
    public Section addSection(String sectionTitle) {
        Section section = new Section(UUID.randomUUID(), this.id, sectionTitle, this.sections.size() + 1);
        this.sections.add(section);
        this.updatedAt = OffsetDateTime.now();
        return section;
    }

    /**
     * Publica el curso en el catálogo público (RN03).
     */
    public void publishCourse() {
        this.isPublished = true;
        this.updatedAt = OffsetDateTime.now();
    }

    /**
     * Despublica el curso retornándolo a estado Borrador (RF14).
     */
    public void unpublishCourse() {
        this.isPublished = false;
        this.updatedAt = OffsetDateTime.now();
    }

    public int countEnrolled() {
        return this.enrolledStudentsCount;
    }

    public void setEnrolledStudentsCount(int count) {
        this.enrolledStudentsCount = Math.max(0, count);
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getInstructorId() { return instructorId; }
    public void setInstructorId(UUID instructorId) { this.instructorId = instructorId; }
    public UUID getAreaId() { return areaId; }
    public void setAreaId(UUID areaId) { this.areaId = areaId; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getSlug() { return slug; }
    public void setSlug(String slug) { this.slug = slug; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getThumbnailUrl() { return thumbnailUrl; }
    public void setThumbnailUrl(String thumbnailUrl) { this.thumbnailUrl = thumbnailUrl; }
    public UUID getThumbnailArchivoId() { return thumbnailArchivoId; }
    public void setThumbnailArchivoId(UUID thumbnailArchivoId) { this.thumbnailArchivoId = thumbnailArchivoId; }
    public boolean isPublished() { return isPublished; }
    public void setPublished(boolean published) { isPublished = published; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
    public List<Section> getSections() { return sections; }
    public void setSections(List<Section> sections) { this.sections = sections; }
}

