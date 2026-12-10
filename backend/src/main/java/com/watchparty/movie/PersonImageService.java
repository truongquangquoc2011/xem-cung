package com.watchparty.movie;

import java.net.http.HttpClient;
import java.text.Normalizer;
import java.time.Duration;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import com.fasterxml.jackson.databind.JsonNode;

@Service
public class PersonImageService {
    private static final Logger log = LoggerFactory.getLogger(PersonImageService.class);
    private static final Pattern MARKS = Pattern.compile("\\p{M}+");

    public record PersonImage(String imageUrl, String sourceUrl) {
    }

    private final RestClient wikipedia;
    private final Map<String, Optional<PersonImage>> cache = Collections.synchronizedMap(
            new LinkedHashMap<>(64, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Optional<PersonImage>> eldest) {
                    return size() > 500;
                }
            });

    public PersonImageService() {
        HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(4))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
        var factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(Duration.ofSeconds(6));
        this.wikipedia = RestClient.builder()
                .baseUrl("https://en.wikipedia.org/w/api.php")
                .requestFactory(factory)
                .defaultHeader("User-Agent", "XemCung/1.0 (https://github.com/truongquangquoc2011/xem-cung)")
                .build();
    }

    public PersonImage findImage(String name) {
        String personName = name == null ? "" : name.strip();
        String key = normalize(personName);
        if (key.isEmpty()) {
            return new PersonImage("", "");
        }

        Optional<PersonImage> cached;
        synchronized (cache) {
            cached = cache.get(key);
        }
        if (cached != null) {
            return cached.orElse(new PersonImage("", ""));
        }

        Optional<PersonImage> result;
        try {
            result = searchExactArticle(personName);
        } catch (RestClientException e) {
            log.warn("Không tra được ảnh chân dung cho '{}': {}", personName, e.getMessage());
            result = Optional.empty();
        }
        synchronized (cache) {
            cache.put(key, result);
        }
        return result.orElse(new PersonImage("", ""));
    }

    private Optional<PersonImage> searchExactArticle(String name) {
        JsonNode search = wikipedia.get()
                .uri(uri -> uri.queryParam("action", "query")
                        .queryParam("list", "search")
                        .queryParam("srsearch", "\"" + name + "\"")
                        .queryParam("srlimit", 10)
                        .queryParam("format", "json")
                        .build())
                .retrieve()
                .body(JsonNode.class);
        JsonNode results = search == null ? null : search.path("query").path("search");
        if (results == null || !results.isArray()) {
            return Optional.empty();
        }

        for (JsonNode result : results) {
            String title = result.path("title").asText("");
            if (!normalize(title).equals(normalize(name))) {
                continue;
            }
            JsonNode pageResponse = wikipedia.get()
                    .uri(uri -> uri.queryParam("action", "query")
                            .queryParam("titles", title)
                            .queryParam("prop", "pageimages")
                            .queryParam("piprop", "thumbnail")
                            .queryParam("pithumbsize", 512)
                            .queryParam("format", "json")
                            .build())
                    .retrieve()
                    .body(JsonNode.class);
            JsonNode pages = pageResponse == null ? null : pageResponse.path("query").path("pages");
            if (pages == null || !pages.isObject()) {
                continue;
            }
            var pageFields = pages.elements();
            if (!pageFields.hasNext()) {
                continue;
            }
            JsonNode page = pageFields.next();
            String imageUrl = page.path("thumbnail").path("source").asText("");
            if (!imageUrl.isBlank()) {
                return Optional.of(new PersonImage(imageUrl, "https://en.wikipedia.org/wiki/" + title.replace(' ', '_')));
            }
        }
        return Optional.empty();
    }

    private static String normalize(String value) {
        return MARKS.matcher(Normalizer.normalize(value, Normalizer.Form.NFD))
                .replaceAll("")
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^\\p{Alnum}]+", " ")
                .strip();
    }
}
