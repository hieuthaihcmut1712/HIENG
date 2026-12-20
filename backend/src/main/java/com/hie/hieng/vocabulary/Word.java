package com.hie.hieng.vocabulary;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "words")
public class Word {

	@Id
	private Long id;

	@Column(name = "deck_id")
	private Long deckId;

	private String term;

	private String phonetic;

	@Column(name = "part_of_speech")
	private String partOfSpeech;

	private String meaning;

	private String example;

	protected Word() {
	}

	public Long getId() {
		return id;
	}

	public Long getDeckId() {
		return deckId;
	}

	public String getTerm() {
		return term;
	}

	public String getPhonetic() {
		return phonetic;
	}

	public String getPartOfSpeech() {
		return partOfSpeech;
	}

	public String getMeaning() {
		return meaning;
	}

	public String getExample() {
		return example;
	}
}

