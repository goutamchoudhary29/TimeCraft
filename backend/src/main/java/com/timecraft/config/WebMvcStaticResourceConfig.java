package com.timecraft.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Maps static resource paths including /assets/** and /images/** to ensure
 * all watch pictures, brand badges, and fallback icons resolve seamlessly
 * regardless of whether paths use /assets/ or /images/.
 */
@Configuration
public class WebMvcStaticResourceConfig implements WebMvcConfigurer {

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/assets/**")
                .addResourceLocations(
                        "classpath:/static/images/",
                        "classpath:/static/assets/",
                        "classpath:/static/",
                        "file:../frontend/images/",
                        "file:../frontend/"
                );

        registry.addResourceHandler("/images/**")
                .addResourceLocations(
                        "classpath:/static/images/",
                        "classpath:/static/",
                        "file:../frontend/images/",
                        "file:../frontend/"
                );
    }
}
