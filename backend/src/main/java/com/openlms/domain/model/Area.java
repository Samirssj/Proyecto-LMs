package com.openlms.domain.model;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Entidad de dominio POO para el Catálogo de Áreas Temáticas (public.areas — RN07, RF04).
 */
public class Area {
    private UUID id;
    private String name;
    private String slug;
    private String description;
    private String iconName;

    public Area() {}

    public Area(UUID id, String name, String slug, String description, String iconName) {
        this.id = id;
        this.name = name;
        this.slug = slug;
        this.description = description;
        this.iconName = iconName;
    }

    /**
     * Filtra los cursos publicados pertenecientes a esta área temática (RF04).
     */
    public List<Course> listCoursesByArea(List<Course> courses) {
        if (courses == null) return List.of();
        return courses.stream()
                .filter(c -> c.isPublished() && this.id != null && this.id.equals(c.getAreaId()))
                .collect(Collectors.toList());
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getSlug() { return slug; }
    public void setSlug(String slug) { this.slug = slug; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getIconName() { return iconName; }
    public void setIconName(String iconName) { this.iconName = iconName; }
}

